import type { EnforceAction, NutriGrade, UserDietProfile } from '../../../shared/contracts.ts';
import type { BridgeKind, ModelStatus, Result, TestVerdict } from '../core/api.ts';
import { dietToSlmPolicy } from '../core/slm.ts';

/** Health checks should feel instant; a classify may first load the model into Ollama. */
const STATUS_TIMEOUT_MS = 2500;
const CLASSIFY_TIMEOUT_MS = 20_000;
const MAX_MODELS = 100;
const MAX_TEXT = 400;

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
    const res = await this.request(bridgeUrl, '/health', { method: 'GET' }, STATUS_TIMEOUT_MS);
    if (!res.ok) return res;
    const status = parseStatus(bridgeUrl, res.data);
    if (status.ok) this.kinds.set(bridgeUrl, status.data.kind);
    return status;
  }

  async selectModel(bridgeUrl: string, modelId: string): Promise<Result<ModelStatus>> {
    if (this.kinds.get(bridgeUrl) === 'slm') return singleModel();
    const res = await this.request(bridgeUrl, '/admin/model', json({ modelId }), STATUS_TIMEOUT_MS);
    return res.ok ? this.status(bridgeUrl) : res;
  }

  async clearCache(bridgeUrl: string): Promise<Result<ModelStatus>> {
    if (this.kinds.get(bridgeUrl) === 'slm') return singleModel();
    const res = await this.request(bridgeUrl, '/admin/cache/clear', json({}), STATUS_TIMEOUT_MS);
    return res.ok ? this.status(bridgeUrl) : res;
  }

  async classify(
    bridgeUrl: string,
    text: string,
    diet: UserDietProfile,
  ): Promise<Result<TestVerdict>> {
    let kind = this.kinds.get(bridgeUrl);
    if (!kind) {
      const status = await this.status(bridgeUrl);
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
      const res = await this.request(bridgeUrl, '/classify', json(body), CLASSIFY_TIMEOUT_MS);
      if (!res.ok) return res;
      const verdict = parseSlmVerdict(res.data);
      return verdict ? { ok: true, data: verdict } : unexpected();
    }

    const body = { post: { postId: 'nutriguard-desktop-test', platform: 'other', text }, diet };
    const res = await this.request(bridgeUrl, '/classify', json(body), CLASSIFY_TIMEOUT_MS);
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
    let response: Response;
    try {
      response = await this.fetchImpl(new URL(path, bridgeUrl), {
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
          ? `The model at ${bridgeUrl} didn't answer in time.`
          : `Can't reach the model at ${bridgeUrl}. Is it running?`,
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

function json(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function unexpected<T>(): Result<T> {
  return { ok: false, error: 'The model server sent an unexpected response.' };
}

function singleModel<T>(): Result<T> {
  return { ok: false, error: 'This bridge runs a single model.' };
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
