import { execFile as execFileCb } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ModelDownloadProgress, Result } from '../core/api.ts';
import { FINE_TUNED_MODEL_ID, ollamaModelFor } from '../core/models.ts';

export const FINE_TUNED_OLLAMA_MODEL = 'nutriguard-lfm2-350m-v7';
export const FINE_TUNED_GGUF_FILENAME = 'nutriguard-lfm25-350m-v7-q4_k_m.gguf';
export const FINE_TUNED_GGUF_SHA256 =
  '746a04968b1ce543f5925d710733b3e371ed5b36867a0113a533b0bb75dd1e78';

/** Hardcoded official release artifact; never accepts a user-supplied URL (0 SSRF risk). */
export const FINE_TUNED_MODEL_URL =
  'https://github.com/meryemeray/Big-Berlin-Hack-November-2026/releases/download/v0.7-lfm25-350m/nutriguard-lfm25-350m-v7-q4_k_m.gguf';

/** Only GitHub and its official release-asset CDN hosts are permitted during redirects. */
const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

const MAX_REDIRECTS = 5;
const MAX_GGUF_BYTES = 512 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;
const OLLAMA_CREATE_TIMEOUT_MS = 5 * 60_000;
const OLLAMA_RM_TIMEOUT_MS = 60_000;
const MAX_ERROR_LEN = 320;

/** Local GGUF / Modelfile artifacts saved in userData/models for known releases. */
const LOCAL_MODEL_FILES: Readonly<Record<string, readonly string[]>> = {
  'distil-lfm2-350m-v7': [FINE_TUNED_GGUF_FILENAME, 'Modelfile'],
  'distil-lfm2-350m-v2': ['nutriguard-lfm25-350m-v2-q4_k_m.gguf'],
  'distil-lfm2-350m-v1': ['nutriguard-lfm25-350m-v1-q4_k_m.gguf'],
  'distil-lfm25-12b-v7': ['nutriguard-lfm25-12b-v7-q4_k_m.gguf'],
};

export interface UninstalledModel {
  modelId: string;
  ollamaModel: string;
}

/** Matches ml/experiments/nutriscore-v2/Modelfile.distil for LFM2.5 chat format. */
export const FINE_TUNED_MODELFILE = [
  `FROM ./${FINE_TUNED_GGUF_FILENAME}`,
  'TEMPLATE "{{- range .Messages }}<|im_start|>{{ .Role }}',
  '{{ .Content }}<|im_end|>',
  '{{ end }}<|im_start|>assistant',
  '"',
  'PARAMETER stop <|im_start|>',
  'PARAMETER stop <|im_end|>',
  'PARAMETER temperature 0.0',
  '',
].join('\n');

export interface InstalledModel {
  modelId: string;
  ollamaModel: string;
  ggufPath: string;
  modelfilePath: string;
}

export type ExecFileRunner = (
  file: string,
  args: readonly string[],
  options: { cwd: string; timeout: number; windowsHide: boolean },
) => Promise<{ stdout: string; stderr: string }>;

type FetchImpl = typeof fetch;

export interface ModelDownloaderDeps {
  modelsDir: string;
  fetchImpl?: FetchImpl;
  execFileImpl?: ExecFileRunner;
  /** Optional SHA-256 digest override (defaults to FINE_TUNED_GGUF_SHA256 on live downloads). */
  expectedSha256?: string | null;
}

/** Resolve Ollama binary even when packaged macOS/Windows GUI apps lack shell PATH entries. */
function resolveOllamaBinary(): string {
  const candidates =
    process.platform === 'darwin'
      ? [
          '/opt/homebrew/bin/ollama',
          '/usr/local/bin/ollama',
          '/Applications/Ollama.app/Contents/Resources/ollama',
        ]
      : process.platform === 'win32'
        ? [join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Ollama', 'ollama.exe')]
        : ['/usr/local/bin/ollama', '/usr/bin/ollama'];
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  return 'ollama';
}

function defaultExecFile(
  file: string,
  args: readonly string[],
  options: { cwd: string; timeout: number; windowsHide: boolean },
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    // Explicitly never uses a shell (shell: false) to eliminate command-injection risk.
    execFileCb(
      file,
      [...args],
      { ...options, shell: false, encoding: 'utf8' },
      (err, stdout, stderr) => {
        if (err) {
          const enriched = err as NodeJS.ErrnoException & { stderr?: string };
          enriched.stderr = typeof stderr === 'string' ? stderr : '';
          reject(enriched);
          return;
        }
        resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
      },
    );
  });
}

/** Validates that a download or redirect URL is HTTPS on an allowlisted GitHub host. */
export function isAllowedDownloadUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  return ALLOWED_DOWNLOAD_HOSTS.has(url.hostname.toLowerCase());
}

/**
 * Downloads the allowlisted fine-tuned LFM2.5-350M GGUF into the app's userData/models
 * directory, writes the LFM2 Modelfile, and imports it into Ollama via `execFile`.
 */
export class ModelDownloader {
  private readonly modelsDir: string;
  private readonly fetchImpl: FetchImpl;
  private readonly execFileImpl: ExecFileRunner;
  private readonly ollamaBin: string;
  private readonly expectedSha256: string | null;
  private inFlight: Promise<Result<InstalledModel>> | null = null;

  constructor({
    modelsDir,
    fetchImpl = fetch,
    execFileImpl = defaultExecFile,
    expectedSha256,
  }: ModelDownloaderDeps) {
    this.modelsDir = modelsDir;
    this.fetchImpl = fetchImpl;
    this.execFileImpl = execFileImpl;
    this.ollamaBin = execFileImpl === defaultExecFile ? resolveOllamaBinary() : 'ollama';
    this.expectedSha256 =
      expectedSha256 !== undefined
        ? expectedSha256
        : fetchImpl === fetch
          ? FINE_TUNED_GGUF_SHA256
          : null;
  }

  install(onProgress?: (progress: ModelDownloadProgress) => void): Promise<Result<InstalledModel>> {
    if (this.inFlight) return this.inFlight;
    const run = this.runInstall(onProgress).finally(() => {
      this.inFlight = null;
    });
    this.inFlight = run;
    return run;
  }

  /**
   * Uninstalls an allowlisted Ollama model via `ollama rm` (shell: false) and deletes any
   * downloaded GGUF weights for that release inside userData/models.
   */
  async uninstall(modelId: string): Promise<Result<UninstalledModel>> {
    const ollamaModel = ollamaModelFor(modelId);
    if (!ollamaModel) {
      return { ok: false, error: 'This built-in model cannot be uninstalled.' };
    }
    if (this.inFlight) {
      return { ok: false, error: 'Wait for the model download to finish first.' };
    }

    try {
      await mkdir(this.modelsDir, { recursive: true });
      await this.execFileImpl(this.ollamaBin, ['rm', ollamaModel], {
        cwd: this.modelsDir,
        timeout: OLLAMA_RM_TIMEOUT_MS,
        windowsHide: true,
      });
    } catch (error) {
      if (!isOllamaNotFoundError(error)) {
        return { ok: false, error: formatOllamaRemoveError(error) };
      }
    }

    const files = Object.hasOwn(LOCAL_MODEL_FILES, modelId)
      ? (LOCAL_MODEL_FILES[modelId] ?? [])
      : [];
    for (const filename of files) {
      await rm(join(this.modelsDir, filename), { force: true }).catch(() => undefined);
    }

    return { ok: true, data: { modelId, ollamaModel } };
  }

  private async runInstall(
    onProgress?: (progress: ModelDownloadProgress) => void,
  ): Promise<Result<InstalledModel>> {
    const emit = (progress: ModelDownloadProgress) => onProgress?.(progress);
    const ggufPath = join(this.modelsDir, FINE_TUNED_GGUF_FILENAME);
    const tmpPath = `${ggufPath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    const modelfilePath = join(this.modelsDir, 'Modelfile');

    try {
      await mkdir(this.modelsDir, { recursive: true });
      emit({
        phase: 'downloading',
        message: 'Downloading fine-tuned LFM2.5-350M v7 (219 MB)…',
        percent: 0,
      });

      const response = await this.fetchAllowlistedRelease();
      if (!response.ok) {
        return {
          ok: false,
          error: `Download failed (HTTP ${response.status}). Check your internet connection and try again.`,
        };
      }

      await this.writeResponseToFile(response, tmpPath, emit);
      await rename(tmpPath, ggufPath);
    } catch (error) {
      await rm(tmpPath, { force: true }).catch(() => undefined);
      return { ok: false, error: formatDownloadError(error) };
    }

    try {
      await writeFile(modelfilePath, FINE_TUNED_MODELFILE, { encoding: 'utf8', mode: 0o600 });
      emit({ phase: 'importing', message: 'Importing into Ollama…' });
      await this.execFileImpl(
        this.ollamaBin,
        ['create', FINE_TUNED_OLLAMA_MODEL, '-f', modelfilePath],
        {
          cwd: this.modelsDir,
          timeout: OLLAMA_CREATE_TIMEOUT_MS,
          windowsHide: true,
        },
      );
    } catch (error) {
      return { ok: false, error: formatOllamaError(error) };
    }

    emit({ phase: 'ready', message: 'Ready!', percent: 100 });
    return {
      ok: true,
      data: {
        modelId: FINE_TUNED_MODEL_ID,
        ollamaModel: FINE_TUNED_OLLAMA_MODEL,
        ggufPath,
        modelfilePath,
      },
    };
  }

  private async fetchAllowlistedRelease(): Promise<Response> {
    let currentUrl = FINE_TUNED_MODEL_URL;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      if (!isAllowedDownloadUrl(currentUrl)) {
        throw new Error('Blocked redirect outside GitHub Releases.');
      }
      const response = await this.fetchImpl(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel().catch(() => undefined);
        const location = response.headers.get('location');
        if (!location) throw new Error('Download redirect missing Location header.');
        currentUrl = new URL(location, currentUrl).href;
        continue;
      }
      return response;
    }
    throw new Error('Too many redirects while downloading the model.');
  }

  private async writeResponseToFile(
    response: Response,
    destPath: string,
    emit: (progress: ModelDownloadProgress) => void,
  ): Promise<void> {
    const contentLengthHeader = response.headers.get('content-length');
    const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : 0;
    const validTotal = Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : 0;
    if (validTotal > MAX_GGUF_BYTES) {
      throw new Error('Model download exceeded the 512 MB safety limit.');
    }

    if (!response.body) {
      const buf = Buffer.from(await response.arrayBuffer());
      if (buf.byteLength === 0) throw new Error('Downloaded model file was empty.');
      if (buf.byteLength > MAX_GGUF_BYTES) {
        throw new Error('Model download exceeded the 512 MB safety limit.');
      }
      if (this.expectedSha256) {
        const actual = createHash('sha256').update(buf).digest('hex');
        if (actual !== this.expectedSha256.toLowerCase()) {
          throw new Error('Model download failed SHA-256 integrity verification.');
        }
      }
      await writeFile(destPath, buf, { mode: 0o600 });
      emit({ phase: 'downloading', message: 'Downloading fine-tuned LFM2.5-350M…', percent: 100 });
      return;
    }

    const writer = createWriteStream(destPath, { mode: 0o600 });
    let writerError: Error | null = null;
    writer.on('error', (err) => {
      writerError = err;
    });
    const hasher = this.expectedSha256 ? createHash('sha256') : null;
    const reader = response.body.getReader();
    let receivedBytes = 0;
    let lastPercent = -1;

    try {
      for (;;) {
        if (writerError) throw writerError;
        const { done, value } = await reader.read();
        if (writerError) throw writerError;
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        receivedBytes += value.byteLength;
        if (receivedBytes > MAX_GGUF_BYTES) {
          throw new Error('Model download exceeded the 512 MB safety limit.');
        }
        hasher?.update(value);
        await writeChunk(writer, value);
        if (validTotal > 0) {
          const percent = Math.min(100, Math.floor((receivedBytes / validTotal) * 100));
          if (percent !== lastPercent) {
            lastPercent = percent;
            emit({
              phase: 'downloading',
              message: `Downloading… ${percent}% (${formatMb(receivedBytes)} / ${formatMb(validTotal)})`,
              percent,
            });
          }
        }
      }
      if (receivedBytes === 0) throw new Error('Downloaded model file was empty.');
      if (hasher && this.expectedSha256) {
        const actual = hasher.digest('hex');
        if (actual !== this.expectedSha256.toLowerCase()) {
          throw new Error('Model download failed SHA-256 integrity verification.');
        }
      }
      await finishStream(writer);
    } catch (error) {
      writer.destroy();
      throw error;
    } finally {
      reader.releaseLock();
    }
  }
}

function writeChunk(
  stream: ReturnType<typeof createWriteStream>,
  chunk: Uint8Array,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => reject(err);
    stream.once('error', onError);
    if (stream.write(chunk)) {
      stream.off('error', onError);
      resolve();
    } else {
      stream.once('drain', () => {
        stream.off('error', onError);
        resolve();
      });
    }
  });
}

function finishStream(stream: ReturnType<typeof createWriteStream>): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.once('error', reject);
    stream.end(() => resolve());
  });
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

function clip(text: string): string {
  const clean = text.trim();
  return clean.length > MAX_ERROR_LEN ? `${clean.slice(0, MAX_ERROR_LEN)}…` : clean;
}

function formatDownloadError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return 'Model download timed out. Please check your connection and try again.';
  }
  if (error instanceof Error && error.message) {
    return clip(error.message);
  }
  return 'Could not download the fine-tuned model.';
}

function isOllamaNotFoundError(error: unknown): boolean {
  const err = error as NodeJS.ErrnoException & { stderr?: string };
  if (err?.code === 'ENOENT') return false;
  const text = `${err?.stderr ?? ''} ${error instanceof Error ? error.message : ''}`.toLowerCase();
  return text.includes('not found') || text.includes('no such model');
}

function formatOllamaRemoveError(error: unknown): string {
  const err = error as NodeJS.ErrnoException & { stderr?: string };
  if (err?.code === 'ENOENT') {
    return 'Ollama is not installed or not on PATH. Install Ollama from ollama.com, then try again.';
  }
  const detail = err?.stderr?.trim() || (error instanceof Error ? error.message : '');
  return detail
    ? `Could not uninstall model from Ollama: ${clip(detail)}`
    : 'Could not uninstall model from Ollama.';
}

function formatOllamaError(error: unknown): string {
  const err = error as NodeJS.ErrnoException & { stderr?: string };
  if (err?.code === 'ENOENT') {
    return 'Ollama is not installed or not on PATH. Install Ollama from ollama.com, then try again.';
  }
  const detail = err?.stderr?.trim() || (error instanceof Error ? error.message : '');
  return detail
    ? `Could not import model into Ollama: ${clip(detail)}`
    : 'Could not import model into Ollama.';
}
