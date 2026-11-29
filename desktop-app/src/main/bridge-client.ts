import type { EnforceAction, NutriGrade, UserDietProfile } from '../../../shared/contracts.ts';
import type { BridgeKind, ModelStatus, Result, TestVerdict } from '../core/api.ts';
import { parseBridgeUrl } from '../core/bridge-url.ts';
import { dietToSlmPolicy } from '../core/slm.ts';

/** Health checks should feel instant; a classify may first load the model into Ollama. */
const STATUS_TIMEOUT_MS = 2500;
const CLASSIFY_TIMEOUT_MS = 20_000;
const MAX_MODELS = 100;
const MAX_BRIDGE_ALLOWLIST = 100;
const MAX_TEXT = 400;
/** Checked by the bridge in strict mode; see ml/desktop_lock.py. */
export const UNLOCK_HEADER = 'X-NutriGuard-Unlock';

const GRADES = new Set<NutriGrade>(['A', 'B', 'C', 'D', 'E']);
const ACTIONS = new Set<EnforceAction>(['allow', 'warn', 'blur', 'skip']);

type Fetch = typeof fetch;

/**
 * Talks to the local model bridge from the main process, so the renderer never makes
 * network requests itself. Understands both bridges in the repo (see BridgeKind) and
 * validates every response before it reaches the UI.
 */
export class BridgeClient {
  /** Last seen bridge kind per address, so a classify knows which format to send. */
  private readonly kinds = new Map<string, BridgeKind>();

  constructor(private readonly fetchImpl: Fetch = fetch) {}

  async status(bridgeUrl: string): Promise<Result<ModelStatus>> {
    const origin = parseBridgeUrl(bridgeUrl);
    if (!origin) return nonLoopback();
    const res = await this.request(origin, '/health', { method: 'GET' }, STATUS_TIMEOUT_MS);
    if (!res.ok) return res;
    const status = parseStatus(origin, res.data);
    if (status.ok) this.kinds.set(origin, status.data.kind);
    return status;
  }

  async selectModel(
    bridgeUrl: string,
    modelId: string,
    unlockToken: string | null = null,
  ): Promise<Result<ModelStatus>> {
    const origin = parseBridgeUrl(bridgeUrl);
    if (!origin) return nonLoopback();
    if (this.kinds.get(origin) === 'slm') return singleModel();
    const res = await this.request(
      origin,
      '/admin/model',
      json({ modelId }, unlockToken),
      STATUS_TIMEOUT_MS,
    );
    return res.ok ? this.status(origin) : res;
  }

  async clearCache(
    bridgeUrl: string,
    unlockToken: string | null = null,
  ): Promise<Result<ModelStatus>> {
    const origin = parseBridgeUrl(bridgeUrl);
    if (!origin) return nonLoopback();
    if (this.kinds.get(origin) === 'slm') return singleModel();
    const res = await this.request(
      origin,
      '/admin/cache/clear',
      json({}, unlockToken),
      STATUS_TIMEOUT_MS,
    );
    return res.ok ? this.status(origin) : res;
  }

  /**
   * Pushes the user's active filter diet to the local bridge (`PUT /admin/diet`).
   * Strict loopback-only; gracefully no-ops when the bridge is offline, returns 404/405
   * (older bridge), or runs the single-model SLM bridge without `/admin/diet`.
   * `unlockToken` (from the app lock) lets the bridge accept the change in strict mode.
   */
  async pushDiet(
    bridgeUrl: string,
    diet: UserDietProfile,
    unlockToken: string | null = null,
  ): Promise<Result<{ synced: boolean }>> {
    const origin = parseBridgeUrl(bridgeUrl);
    if (!origin) return nonLoopback();
    if (this.kinds.get(origin) === 'slm') return { ok: true, data: { synced: false } };

    // Omit strictModeLocked on the wire; the bridge never trusts client-supplied lock state.
    const payload = {
      preset: diet.preset,
      rules: diet.rules,
      minSeverityToEnforce: diet.minSeverityToEnforce,
      allowlistedAuthors: diet.allowlistedAuthors.slice(0, MAX_BRIDGE_ALLOWLIST),
      alwaysShowFollowing: diet.alwaysShowFollowing ?? true,
      maxGrade: diet.maxGrade ?? 'E',
      customTopics: diet.customTopics ?? [],
    };

    let response: Response;
    try {
      response = await this.fetchImpl(new URL('/admin/diet', origin), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(unlockToken ? { [UNLOCK_HEADER]: unlockToken } : {}),
        },
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
      });
    } catch {
      // Bridge offline or timed out: diet remains persisted locally and syncs when online.
      return { ok: true, data: { synced: false } };
    }

    if (response.status === 404 || response.status === 405) {
      return { ok: true, data: { synced: false } };
    }

    if (!response.ok) {
      let data: unknown;
      try {
        data = await response.json();
      } catch {
        data = undefined;
      }
      const detail = isRecord(data) && typeof data.detail === 'string' ? `: ${data.detail}` : '';
      return { ok: false, error: `The model server answered ${response.status}${clip(detail)}` };
    }

    return { ok: true, data: { synced: true } };
  }

  async classify(
    bridgeUrl: string,
    text: string,
    diet: UserDietProfile,
    unlockToken: string | null = null,
  ): Promise<Result<TestVerdict>> {
    const origin = parseBridgeUrl(bridgeUrl);
    if (!origin) return nonLoopback();
    let kind = this.kinds.get(origin);
    if (!kind) {
      const status = await this.status(origin);
      if (!status.ok) return status;
      kind = status.data.kind;
    }

    if (kind === 'slm') {
      // Same flat signal the extension sends, plus the user's choices as a policy.
      const body = {
        platform: 'instagram',
        kind: 'post',
        author: null,
        caption: text,
        altText: [],
        policy: dietToSlmPolicy(diet),
      };
      const res = await this.request(
        origin,
        '/classify',
        json(body, unlockToken),
        CLASSIFY_TIMEOUT_MS,
      );
      if (!res.ok) return res;
      const verdict = parseSlmVerdict(res.data);
      return verdict ? { ok: true, data: verdict } : unexpected();
    }

    // Omit strictModeLocked on the wire for consistency with pushDiet; bridge reads desktop-lock.json.
    const wireDiet = { ...diet };
    delete (wireDiet as { strictModeLocked?: boolean }).strictModeLocked;
    const body = {
      post: { postId: 'nutriguard-desktop-test', platform: 'other', author: '@desktop-test', text },
      diet: wireDiet,
    };
    const res = await this.request(
      origin,
      '/classify',
      json(body, unlockToken),
      CLASSIFY_TIMEOUT_MS,
    );
    if (!res.ok) return res;
    const verdict = isRecord(res.data) ? parseVerdict(res.data.verdict) : null;
    return verdict ? { ok: true, data: verdict } : unexpected();
  }

  private async request(
    bridgeUrl: string,
    path: string,
    init: RequestInit,
    timeoutMs: number,
  ): Promise<Result<unknown>> {
    const origin = parseBridgeUrl(bridgeUrl);
    if (!origin) return nonLoopback();

    let response: Response;
    try {
      response = await this.fetchImpl(new URL(path, origin), {
        ...init,
        // Never follow a redirect away from the loopback bridge.
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
      return {
        ok: false,
        error: timedOut
          ? `The model at ${origin} didn't answer in time.`
          : `Can't reach the model at ${origin}. Is it running?`,
      };
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      data = undefined;
    }
    if (!response.ok) {
      const detail = isRecord(data) && typeof data.detail === 'string' ? `: ${data.detail}` : '';
      return { ok: false, error: `The model server answered ${response.status}${clip(detail)}` };
    }
    return data === undefined ? unexpected() : { ok: true, data };
  }
}

function json(body: unknown, unlockToken: string | null = null): RequestInit {
  return {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(unlockToken ? { [UNLOCK_HEADER]: unlockToken } : {}),
    },
    body: JSON.stringify(body),
  };
}

function unexpected<T>(): Result<T> {
  return { ok: false, error: 'The model server sent an unexpected response.' };
}

function singleModel<T>(): Result<T> {
  return { ok: false, error: 'This bridge runs a single model.' };
}

function nonLoopback<T>(): Result<T> {
  return { ok: false, error: 'Bridge address must be a local loopback URL.' };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clip(text: string): string {
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseStatus(bridgeUrl: string, data: unknown): Result<ModelStatus> {
  if (!isRecord(data)) return unexpected();

  // ml/distil-content-guard: one fine-tuned model, reported as configuredModel.
  if (typeof data.configuredModel === 'string' && !Array.isArray(data.availableModels)) {
    const model = clip(data.configuredModel);
    const backend =
      typeof data.device === 'string'
        ? data.device
        : typeof data.openaiBaseUrl === 'string'
          ? 'OpenAI-compatible server'
          : 'local';
    return {
      ok: true,
      data: {
        bridgeUrl,
        kind: 'slm',
        activeModel: model,
        backend: clip(backend),
        availableModels: [model],
        canSwitch: false,
        cacheSize: null,
      },
    };
  }

  // ml/experiments/nutriscore-v2: model registry with switching and a cache.
  if (typeof data.activeModel !== 'string' || typeof data.backend !== 'string') {
    return unexpected();
  }
  const models = Array.isArray(data.availableModels)
    ? data.availableModels.filter((id): id is string => typeof id === 'string')
    : [];
  return {
    ok: true,
    data: {
      bridgeUrl,
      kind: 'registry',
      activeModel: clip(data.activeModel),
      backend: clip(data.backend),
      availableModels: models.slice(0, MAX_MODELS).map(clip),
      canSwitch: true,
      cacheSize: isFiniteNumber(data.cacheSize) ? data.cacheSize : 0,
    },
  };
}

/** Flat verdict from ml/distil-content-guard: action, label, reason, healthScore, model. */
function parseSlmVerdict(data: unknown): TestVerdict | null {
  if (!isRecord(data)) return null;
  const { action, label, reason, healthScore, model, latencyMs } = data;
  if (typeof action !== 'string' || !ACTIONS.has(action as EnforceAction)) return null;
  if (!isFiniteNumber(healthScore)) return null;
  return {
    grade: null,
    action: action as EnforceAction,
    title: typeof label === 'string' && label.trim() ? clip(label) : 'Result',
    explanation: typeof reason === 'string' ? clip(reason) : '',
    healthScore: Math.min(100, Math.max(0, Math.round(healthScore))),
    confidence: null,
    modelId: typeof model === 'string' ? clip(model) : 'unknown',
    inferenceMs: isFiniteNumber(latencyMs) ? latencyMs : 0,
  };
}

function parseVerdict(data: unknown): TestVerdict | null {
  if (!isRecord(data)) return null;
  const { grade, action, title, explanation, healthScore, confidence, modelId, inferenceMs } = data;
  if (typeof grade !== 'string' || !GRADES.has(grade as NutriGrade)) return null;
  if (typeof action !== 'string' || !ACTIONS.has(action as EnforceAction)) return null;
  if (typeof title !== 'string' || typeof explanation !== 'string') return null;
  if (!isFiniteNumber(healthScore)) return null;
  return {
    grade: grade as NutriGrade,
    action: action as EnforceAction,
    title: clip(title),
    explanation: clip(explanation),
    healthScore: Math.min(100, Math.max(0, Math.round(healthScore))),
    confidence: isFiniteNumber(confidence) ? Math.min(100, Math.max(0, confidence)) : 0,
    modelId: typeof modelId === 'string' ? clip(modelId) : 'unknown',
    inferenceMs: isFiniteNumber(inferenceMs) ? inferenceMs : 0,
  };
}
