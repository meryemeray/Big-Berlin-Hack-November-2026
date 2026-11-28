import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { parseSlmVerdict } from '../core/classifier';
import {
  isBackgroundRequest,
  type SlmClassifyResponse,
  type SlmHealthResponse,
} from '../core/messages';
import type { PostSignal, Verdict } from '../core/types';

const BRIDGE_BASE_URL = 'http://127.0.0.1:8787';
const HEALTH_TIMEOUT_MS = 400;
const CLASSIFY_TIMEOUT_MS = 12_000;
const HEALTH_CACHE_MS = 5_000;
const MAX_VERDICT_CACHE = 300;

interface CachedHealth {
  at: number;
  value: SlmHealthResponse;
}

let cachedHealth: CachedHealth | null = null;
const verdictCache = new Map<string, { verdict: Verdict; model?: string; latencyMs?: number }>();

function signalCacheKey(signal: PostSignal): string {
  return [
    signal.platform,
    signal.kind,
    signal.author ?? '',
    signal.caption,
    signal.altText.join('|'),
    signal.imageUrl ?? '',
    signal.audioUrl ?? '',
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
    const data = (await res.json()) as { activeModel?: unknown; configuredModel?: unknown };
    const rawModel = data.activeModel ?? data.configuredModel;
    const value: SlmHealthResponse = {
      online: true,
      model:
        typeof rawModel === 'string' && rawModel.trim().length > 0
          ? rawModel.trim()
          : 'Qwen3.5-0.8B-LoRA',
    };
    cachedHealth = { at: now, value };
    return value;
  } catch {
    const value: SlmHealthResponse = { online: false };
    cachedHealth = { at: now, value };
    return value;
  }
}

async function classifyViaBridge(signal: PostSignal): Promise<SlmClassifyResponse> {
  const key = signalCacheKey(signal);
  const cached = verdictCache.get(key);
  if (cached) return { ok: true, ...cached };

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
        adLinkText: signal.adLinkText,
        audioTitle: signal.audioTitle,
        mediaType: signal.mediaType,
        caption: signal.caption,
        altText: signal.altText,
        imageUrl: signal.imageUrl,
        audioUrl: signal.audioUrl,
      }),
      signal: AbortSignal.timeout(CLASSIFY_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false };

    const raw = (await res.json()) as Record<string, unknown>;
    const verdict = parseSlmVerdict(raw);
    if (!verdict) return { ok: false };

    const nested =
      typeof raw.verdict === 'object' && raw.verdict !== null
        ? (raw.verdict as Record<string, unknown>)
        : undefined;
    const modelRaw = raw.model ?? nested?.modelId;
    const latencyRaw = raw.latencyMs ?? nested?.inferenceMs;
    const entry = {
      verdict,
      model: typeof modelRaw === 'string' ? modelRaw : undefined,
      latencyMs: typeof latencyRaw === 'number' ? latencyRaw : undefined,
    };
    setCachedVerdict(key, entry);
    return { ok: true, ...entry };
  } catch {
    cachedHealth = { at: Date.now(), value: { online: false } };
    return { ok: false };
  }
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!isBackgroundRequest(message)) return false;

    if (message.type === 'slm:health') {
      void probeHealth().then(sendResponse);
      return true;
    }

    if (message.type === 'slm:classify') {
      void classifyViaBridge(message.signal).then(sendResponse);
      return true;
    }

    return false;
  });
});
