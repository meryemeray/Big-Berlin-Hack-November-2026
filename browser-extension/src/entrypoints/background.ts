import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { parseSlmVerdict } from '../core/classifier';
import {
  type FramePayload,
  isBackgroundRequest,
  type SlmClassifyResponse,
  type SlmFrameResponse,
  type SlmHealthResponse,
} from '../core/messages';
import { createLimiter } from '../core/limiter';
import { captionWithTranscript } from '../core/transcript';
import type { PostSignal, Verdict } from '../core/types';

// Privacy & Security Architecture:
// All feed classification and Reel speech-to-text run exclusively through this background
// service worker against loopback-only local servers (127.0.0.1:8787 and 127.0.0.1:8788).
// Why: social feed captions, media URLs, and spoken audio transcripts contain sensitive
// personal interests and are never sent to cloud APIs; routing through the SW also avoids
// mixed-content/CORS exposure to untrusted social-media page scripts.
const BRIDGE_BASE_URL = 'http://127.0.0.1:8787';
/** Local speech-to-text service (ml/speech-to-text/serve.py). Optional: videos are still
 * classified from their caption when it isn't running. */
const STT_BASE_URL = 'http://127.0.0.1:8788';
/** Audio download (≤5 s on the server) + Whisper (~1–2 s on a laptop CPU). Counted from when
 * the request is sent, not while it waits for a free slot. */
const TRANSCRIBE_TIMEOUT_MS = 8_000;
/** Whisper works through one clip at a time. Sending more at once only makes the last ones in
 * line time out (seen in Firefox: 7 of the first ~40 videos after a page load). */
const MAX_PARALLEL_TRANSCRIPTIONS = 2;
const HEALTH_TIMEOUT_MS = 1_200;
const CLASSIFY_TIMEOUT_MS = 26_000;
const HEALTH_CACHE_MS = 2_000;
/** OCR on one frame (~0.5 s) plus a model run, possibly queued behind feed posts. */
const FRAME_TIMEOUT_MS = 20_000;
const MAX_VERDICT_CACHE = 300;

interface CachedHealth {
  at: number;
  value: SlmHealthResponse;
}

let cachedHealth: CachedHealth | null = null;
let lastBridgeSignature: string | null = null;
const verdictCache = new Map<string, { verdict: Verdict; model?: string; latencyMs?: number }>();
/** The bridge reports `<model>:fallback` while its model server is down; same model for us. */
function baseModelId(model: string | undefined): string {
  return (model ?? '').replace(/:fallback$/, '');
}

function syncBridgeSignature(model: string | undefined, configVersion: number | undefined): void {
  // Only a real model switch or new filters make cached verdicts stale, not a fallback answer.
  const sig = `${baseModelId(model)}@${configVersion ?? 0}`;
  if (lastBridgeSignature !== null && lastBridgeSignature !== sig) {
    verdictCache.clear();
  }
  lastBridgeSignature = sig;
}

function signalCacheKey(signal: PostSignal): string {
  return [
    signal.platform,
    signal.kind,
    signal.author ?? '',
    signal.caption,
    signal.altText.join('|'),
    signal.isSponsored ? '1' : '0',
    signal.isAd ? '1' : '0',
    signal.isSuggested ? '1' : '0',
    signal.adLinkText ?? '',
    signal.audioTitle ?? '',
    signal.imageUrl ?? '',
    signal.audioUrl ?? '',
    signal.isFollowing ? 'following' : '',
  ].join('|');
}

function setCachedVerdict(
  key: string,
  entry: { verdict: Verdict; model?: string; latencyMs?: number },
): void {
  if (verdictCache.has(key)) verdictCache.delete(key);
  verdictCache.set(key, entry);
  while (verdictCache.size > MAX_VERDICT_CACHE) {
    const oldest = verdictCache.keys().next().value;
    if (!oldest) break;
    verdictCache.delete(oldest);
  }
}

async function probeHealth(): Promise<SlmHealthResponse> {
  const now = Date.now();
  if (cachedHealth && now - cachedHealth.at < HEALTH_CACHE_MS) {
    return cachedHealth.value;
  }
  try {
    const res = await fetch(`${BRIDGE_BASE_URL}/health`, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
    });
    if (!res.ok) {
      const value: SlmHealthResponse = { online: false };
      cachedHealth = { at: now, value };
      return value;
    }
    const data = (await res.json()) as {
      activeModel?: unknown;
      configuredModel?: unknown;
      configVersion?: unknown;
      strictMode?: unknown;
      locked?: unknown;
      frameAnalysis?: unknown;
    };
    const rawModel = data.activeModel ?? data.configuredModel;
    const model =
      typeof rawModel === 'string' && rawModel.trim().length > 0
        ? rawModel.trim()
        : 'LFM2.5-350M-LoRA';
    const configVersion =
      typeof data.configVersion === 'number' && Number.isFinite(data.configVersion)
        ? data.configVersion
        : undefined;
    syncBridgeSignature(model, configVersion);
    const value: SlmHealthResponse = {
      online: true,
      model,
      ...(configVersion !== undefined ? { configVersion } : {}),
      strictMode: data.strictMode === true,
      locked: data.locked === true,
      frames: data.frameAnalysis === true,
    };
    cachedHealth = { at: now, value };
    return value;
  } catch {
    const value: SlmHealthResponse = { online: false };
    cachedHealth = { at: now, value };
    return value;
  }
}

const limitTranscriptions = createLimiter(MAX_PARALLEL_TRANSCRIPTIONS);
/** The same video is often asked for twice at once (preloaded + on screen): share one request. */
const pendingTranscripts = new Map<string, Promise<string>>();

/** Spoken words of a video, or '' when there's no speech or the service isn't running. */
function transcribe(audioUrl: string | undefined): Promise<string> {
  if (!audioUrl) return Promise.resolve('');
  const key = audioUrl.split('?')[0] ?? audioUrl; // the query string holds expiring signatures
  const pending = pendingTranscripts.get(key);
  if (pending) return pending;
  const request = limitTranscriptions(() => requestTranscript(audioUrl)).finally(() =>
    pendingTranscripts.delete(key),
  );
  pendingTranscripts.set(key, request);
  return request;
}

async function requestTranscript(audioUrl: string): Promise<string> {
  const started = Date.now();
  try {
    const res = await fetch(`${STT_BASE_URL}/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      body: JSON.stringify({ audioUrl }),
      signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(`[Sift] speech-to-text answered ${res.status}; using the caption only`);
      return '';
    }
    const data = (await res.json()) as { text?: unknown };
    const text = typeof data.text === 'string' ? data.text.trim() : '';
    // Log timing and length only — never print private spoken transcripts to DevTools console.
    console.info(
      '[Sift] transcript in %d ms (%s)',
      Date.now() - started,
      text ? `${text.length} chars` : 'no speech',
    );
    return text;
  } catch (error) {
    console.warn('[Sift] speech-to-text unreachable; using the caption only:', error);
    return '';
  }
}

async function classifyViaBridge(signal: PostSignal): Promise<SlmClassifyResponse> {
  // Check bridge health/configVersion (cached <= 2s) so Desktop App diet/model switches
  // immediately invalidate stale cached verdicts without requiring a page reload.
  const health = await probeHealth();
  if (!health.online) return { ok: false };

  const key = signalCacheKey(signal);
  const cached = verdictCache.get(key);
  if (cached) return { ok: true, ...cached, configVersion: health.configVersion };

  const skipPreStt = Boolean(
    signal.isFollowing && !signal.isSponsored && !signal.isAd && !signal.isSuggested,
  );
  const transcript = skipPreStt ? '' : await transcribe(signal.audioUrl);
  try {
    const res = await fetch(`${BRIDGE_BASE_URL}/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      body: JSON.stringify({
        platform: signal.platform,
        kind: signal.kind,
        author: signal.author ?? '@unknown',
        isSponsored: Boolean(signal.isSponsored || signal.isAd),
        isAd: Boolean(signal.isAd),
        isSuggested: Boolean(signal.isSuggested),
        isFollowing: Boolean(signal.isFollowing),
        adLinkText: signal.adLinkText,
        audioTitle: signal.audioTitle,
        mediaType: signal.mediaType,
        caption: captionWithTranscript(signal.caption, transcript),
        altText: signal.altText,
        imageUrl: signal.imageUrl,
        audioUrl: transcript ? undefined : signal.audioUrl,
      }),
      signal: AbortSignal.timeout(CLASSIFY_TIMEOUT_MS),
    });
    if (!res.ok) {
      // Live mode leaves the post unjudged when the local bridge fails.
      console.warn(`[Sift] classifier answered ${res.status}; leaving post unjudged`);
      return { ok: false };
    }

    const raw = (await res.json()) as Record<string, unknown>;
    const verdict = parseSlmVerdict(raw);
    if (!verdict) {
      console.warn('[Sift] classifier sent an unreadable verdict; ignoring response');
      return { ok: false };
    }

    const nested =
      typeof raw.verdict === 'object' && raw.verdict !== null
        ? (raw.verdict as Record<string, unknown>)
        : undefined;
    const modelRaw = raw.model ?? nested?.modelId;
    const latencyRaw = raw.latencyMs ?? nested?.inferenceMs;
    const configVersion =
      typeof raw.configVersion === 'number' && Number.isFinite(raw.configVersion)
        ? raw.configVersion
        : health.configVersion;
    const model = typeof modelRaw === 'string' ? modelRaw : health.model;
    syncBridgeSignature(model, configVersion);
    const entry = {
      verdict,
      model,
      latencyMs: typeof latencyRaw === 'number' ? latencyRaw : undefined,
    };
    // Never cache `:fallback` heuristic verdicts so a temporary model restart cannot poison
    // the cache once the fine-tuned local SLM comes back online.
    if (!model?.endsWith(':fallback')) setCachedVerdict(key, entry);
    return {
      ok: true,
      ...entry,
      ...(configVersion !== undefined ? { configVersion } : {}),
    };
  } catch (error) {
    console.warn('[Sift] classifier unreachable; leaving post unjudged:', error);
    cachedHealth = { at: Date.now(), value: { online: false } };
    return { ok: false };
  }
}

/** Frames wait their turn: feed posts on screen matter more than a Reel's 45 s frame. */
const limitFrames = createLimiter(1);

/** The signal fields the bridge reads, without media links: a frame request reads the frame only. */
function frameRequestBody(signal: PostSignal, frame: FramePayload): string {
  return JSON.stringify({
    platform: signal.platform,
    kind: signal.kind,
    author: signal.author ?? '@unknown',
    isSponsored: Boolean(signal.isSponsored || signal.isAd),
    isAd: Boolean(signal.isAd),
    isSuggested: Boolean(signal.isSuggested),
    isFollowing: Boolean(signal.isFollowing),
    adLinkText: signal.adLinkText,
    audioTitle: signal.audioTitle,
    mediaType: signal.mediaType,
    caption: signal.caption,
    altText: signal.altText,
    frame: { timeSec: Math.round(frame.timeSec * 100) / 100, image: frame.image },
  });
}

async function classifyFrameViaBridge(
  signal: PostSignal,
  frame: FramePayload,
): Promise<SlmFrameResponse> {
  const health = await probeHealth();
  if (!health.online || !health.frames) return { ok: false };
  return limitFrames(async () => {
    const started = Date.now();
    try {
      const res = await fetch(`${BRIDGE_BASE_URL}/classify/frame`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        body: frameRequestBody(signal, frame),
        signal: AbortSignal.timeout(FRAME_TIMEOUT_MS),
      });
      if (!res.ok) {
        console.warn(`[Sift] frame analysis answered ${res.status}; keeping the post's verdict`);
        return { ok: false };
      }
      const raw = (await res.json()) as Record<string, unknown>;
      const info =
        typeof raw.frame === 'object' && raw.frame !== null
          ? (raw.frame as Record<string, unknown>)
          : {};
      // Timing and status only: never print what the frame said.
      console.info(
        '[Sift] frame at %ss read in %d ms (%s)',
        frame.timeSec.toFixed(1),
        Date.now() - started,
        typeof info.status === 'string' ? info.status : 'ok',
      );
      if (raw.verdict === null) return { ok: true, verdict: null };
      const verdict = parseSlmVerdict(raw);
      return verdict ? { ok: true, verdict } : { ok: false };
    } catch (error) {
      console.warn("[Sift] frame analysis unreachable; keeping the post's verdict:", error);
      return { ok: false };
    }
  });
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Only accept runtime messages from our own extension contexts.
    if (sender.id && sender.id !== browser.runtime.id) return false;
    if (!isBackgroundRequest(message)) return false;

    if (message.type === 'slm:health') {
      void probeHealth()
        .then(sendResponse)
        .catch(() => sendResponse({ online: false } satisfies SlmHealthResponse));
      return true;
    }

    if (message.type === 'slm:classify') {
      // Classification requests originate only from feed content scripts running in a tab.
      if (!sender.tab) return false;
      void classifyViaBridge(message.signal)
        .then(sendResponse)
        .catch(() => sendResponse({ ok: false } satisfies SlmClassifyResponse));
      return true;
    }

    if (message.type === 'slm:frame') {
      // Frames come from the feed content script in a tab, like classification requests.
      if (!sender.tab) return false;
      void classifyFrameViaBridge(message.signal, message.frame)
        .then(sendResponse)
        .catch(() => sendResponse({ ok: false } satisfies SlmFrameResponse));
      return true;
    }

    return false;
  });
});
