import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelDownloadProgress } from '../core/api.ts';
import { FINE_TUNED_MODEL_ID } from '../core/models.ts';
import {
  FINE_TUNED_GGUF_FILENAME,
  FINE_TUNED_MODEL_URL,
  FINE_TUNED_MODELFILE,
  FINE_TUNED_OLLAMA_MODEL,
  isAllowedDownloadUrl,
  ModelDownloader,
} from './model-downloader.ts';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'nutriguard-model-dl-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function streamResponse(chunks: Uint8Array[], totalBytes?: number): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  const headers = new Headers();
  if (totalBytes !== undefined) headers.set('content-length', String(totalBytes));
  return new Response(body, { status: 200, headers });
}

describe('isAllowedDownloadUrl', () => {
  it('allows only HTTPS URLs on GitHub release hosts', () => {
    expect(isAllowedDownloadUrl(FINE_TUNED_MODEL_URL)).toBe(true);
    expect(
      isAllowedDownloadUrl(
        'https://objects.githubusercontent.com/github-production-release-asset/test.gguf',
      ),
    ).toBe(true);
    expect(
      isAllowedDownloadUrl('https://release-assets.githubusercontent.com/asset/model.gguf'),
    ).toBe(true);
  });

  it('rejects HTTP, non-GitHub hosts, credentials, and invalid URLs', () => {
    expect(isAllowedDownloadUrl('http://github.com/test.gguf')).toBe(false);
    expect(isAllowedDownloadUrl('https://evil.example/model.gguf')).toBe(false);
    expect(isAllowedDownloadUrl('https://github.com.evil.com/model.gguf')).toBe(false);
    expect(isAllowedDownloadUrl('https://user:pass@github.com/model.gguf')).toBe(false);
    expect(isAllowedDownloadUrl('https://127.0.0.1:8787/model.gguf')).toBe(false);
    expect(isAllowedDownloadUrl('not a url')).toBe(false);
  });
});

describe('ModelDownloader', () => {
  it('downloads via allowlisted GitHub redirect, writes Modelfile, and imports via ollama execFile', async () => {
    const cdnUrl = 'https://objects.githubusercontent.com/assets/nutriguard.gguf';
    const payload = new Uint8Array([0x47, 0x47, 0x55, 0x46, 0x03, 0x00, 0x00, 0x00]);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: cdnUrl } }))
      .mockResolvedValueOnce(
        streamResponse([payload.slice(0, 4), payload.slice(4)], payload.byteLength),
      );
    const execFileMock = vi.fn(async () => ({ stdout: 'success\n', stderr: '' }));
    const progress: ModelDownloadProgress[] = [];

    const downloader = new ModelDownloader({
      modelsDir: dir,
      fetchImpl: fetchMock as unknown as typeof fetch,
      execFileImpl: execFileMock,
    });
    const result = await downloader.install((p) => progress.push(p));

    expect(result).toEqual({
      ok: true,
      data: {
        modelId: FINE_TUNED_MODEL_ID,
        ollamaModel: FINE_TUNED_OLLAMA_MODEL,
        ggufPath: join(dir, FINE_TUNED_GGUF_FILENAME),
        modelfilePath: join(dir, 'Modelfile'),
      },
    });

    // Only hit the hardcoded GitHub release URL and its allowlisted GitHub CDN redirect.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(FINE_TUNED_MODEL_URL);
    expect(fetchMock.mock.calls[1]?.[0]).toBe(cdnUrl);

    // Saved exact GGUF bytes and Modelfile with no leftover temp file.
    const savedBytes = await readFile(join(dir, FINE_TUNED_GGUF_FILENAME));
    expect([...savedBytes]).toEqual([...payload]);
    expect(await readFile(join(dir, 'Modelfile'), 'utf8')).toBe(FINE_TUNED_MODELFILE);
    expect((await readdir(dir)).sort()).toEqual(['Modelfile', FINE_TUNED_GGUF_FILENAME]);

    // Invoked `ollama create nutriguard-lfm2-350m-v1 -f <modelfilePath>` with cwd = modelsDir.
    expect(execFileMock).toHaveBeenCalledWith(
      'ollama',
      ['create', FINE_TUNED_OLLAMA_MODEL, '-f', join(dir, 'Modelfile')],
      expect.objectContaining({ cwd: dir, windowsHide: true }),
    );

    // Reported downloading -> importing -> ready phases.
    expect(progress.map((p) => p.phase)).toEqual(
      expect.arrayContaining(['downloading', 'importing', 'ready']),
    );
  });

  it('blocks redirects to untrusted hosts and cleans up temp files', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'https://evil.example/payload.gguf' },
      }),
    );
    const execFileMock = vi.fn();
    const downloader = new ModelDownloader({
      modelsDir: dir,
      fetchImpl: fetchMock as unknown as typeof fetch,
      execFileImpl: execFileMock,
    });

    const result = await downloader.install();
    expect(result).toEqual({
      ok: false,
      error: 'Blocked redirect outside GitHub Releases.',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(execFileMock).not.toHaveBeenCalled();
    expect(await readdir(dir)).toEqual([]);
  });

  it('reports a helpful message when Ollama is not installed (ENOENT)', async () => {
    const payload = new Uint8Array([1, 2, 3, 4]);
    const fetchMock = vi.fn().mockResolvedValueOnce(streamResponse([payload], payload.byteLength));
    const enoent = Object.assign(new Error('spawn ollama ENOENT'), { code: 'ENOENT' });
    const execFileMock = vi.fn().mockRejectedValueOnce(enoent);

    const downloader = new ModelDownloader({
      modelsDir: dir,
      fetchImpl: fetchMock as unknown as typeof fetch,
      execFileImpl: execFileMock,
    });

    const result = await downloader.install();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Ollama is not installed');
  });

  it('reports HTTP failures without invoking Ollama', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('Not Found', { status: 404 }));
    const execFileMock = vi.fn();
    const downloader = new ModelDownloader({
      modelsDir: dir,
      fetchImpl: fetchMock as unknown as typeof fetch,
      execFileImpl: execFileMock,
    });

    const result = await downloader.install();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('404');
    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('uninstalls an allowlisted Ollama model and deletes local GGUF + Modelfile', async () => {
    await writeFile(join(dir, FINE_TUNED_GGUF_FILENAME), new Uint8Array([1, 2, 3]));
    await writeFile(join(dir, 'Modelfile'), FINE_TUNED_MODELFILE);
    const execFileMock = vi.fn(async () => ({ stdout: 'deleted\n', stderr: '' }));
    const downloader = new ModelDownloader({ modelsDir: dir, execFileImpl: execFileMock });

    const result = await downloader.uninstall(FINE_TUNED_MODEL_ID);
    expect(result).toEqual({
      ok: true,
      data: {
        modelId: FINE_TUNED_MODEL_ID,
        ollamaModel: FINE_TUNED_OLLAMA_MODEL,
      },
    });
    expect(execFileMock).toHaveBeenCalledWith(
      'ollama',
      ['rm', FINE_TUNED_OLLAMA_MODEL],
      expect.objectContaining({ cwd: dir, windowsHide: true }),
    );
    expect(await readdir(dir)).toEqual([]);
  });

  it('refuses to uninstall built-in or unknown models without calling Ollama', async () => {
    const execFileMock = vi.fn();
    const downloader = new ModelDownloader({ modelsDir: dir, execFileImpl: execFileMock });

    for (const badId of ['heuristic-dev', 'unknown-model', '../evil; rm -rf /']) {
      const result = await downloader.uninstall(badId);
      expect(result.ok).toBe(false);
    }
    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('still deletes local GGUF weights when Ollama reports the model is already gone', async () => {
    await writeFile(join(dir, FINE_TUNED_GGUF_FILENAME), new Uint8Array([9, 9]));
    const notFound = Object.assign(new Error('exit 1'), {
      stderr: "Error: model 'nutriguard-lfm2-350m-v7' not found",
    });
    const execFileMock = vi.fn().mockRejectedValueOnce(notFound);
    const downloader = new ModelDownloader({ modelsDir: dir, execFileImpl: execFileMock });

    const result = await downloader.uninstall(FINE_TUNED_MODEL_ID);
    expect(result.ok).toBe(true);
    expect(await readdir(dir)).toEqual([]);
  });

  it('reports a helpful message when Ollama is missing during uninstall (ENOENT)', async () => {
    const enoent = Object.assign(new Error('spawn ollama ENOENT'), { code: 'ENOENT' });
    const execFileMock = vi.fn().mockRejectedValueOnce(enoent);
    const downloader = new ModelDownloader({ modelsDir: dir, execFileImpl: execFileMock });

    const result = await downloader.uninstall(FINE_TUNED_MODEL_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Ollama is not installed');
  });
});
