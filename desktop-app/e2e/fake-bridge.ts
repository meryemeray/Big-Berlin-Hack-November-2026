import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RecordedRequest {
  method: string;
  path: string;
  body: unknown;
  /** X-NutriGuard-Unlock: the app signs its filter pushes for strict mode. */
  unlockToken?: string;
}

export interface FakeBridge {
  url: string;
  activeModel: string;
  readonly models: string[];
  readonly requests: RecordedRequest[];
  /** Last filters the app sent with PUT /admin/diet (null until it sent any). */
  diet: unknown;
  close(): Promise<void>;
}

const RAGE_BAIT = /traitors|parliament/i;

/**
 * Stand-in for ml/experiments/nutriscore-v2/serve_local.py with the same endpoints and
 * response shapes, so E2E tests don't need Python. Applies the diet it receives the way
 * the real policy engine does, so tests can check the app sends the user's filters.
 */
export async function startFakeBridge(activeModel = 'heuristic-dev'): Promise<FakeBridge> {
  const bridge: FakeBridge = {
    url: '',
    activeModel,
    models: ['heuristic-dev', 'base-lfm2-350m', 'distil-lfm2-350m-v1'],
    requests: [],
    diet: null,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
  let cacheSize = 3;
  let configVersion = 1;

  const server = createServer(async (req, res) => {
    const body = req.method === 'POST' || req.method === 'PUT' ? await readJson(req) : undefined;
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    const unlock = req.headers['x-nutriguard-unlock'];
    bridge.requests.push({
      method: req.method ?? 'GET',
      path,
      body,
      ...(typeof unlock === 'string' && { unlockToken: unlock }),
    });

    const send = (status: number, payload: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    };

    if (req.method === 'GET' && path === '/health') {
      return send(200, {
        status: 'ok',
        activeModel: bridge.activeModel,
        backend: bridge.activeModel === 'heuristic-dev' ? 'heuristic' : 'ollama',
        availableModels: bridge.models,
        cacheSize,
        offline: true,
      });
    }
    if (req.method === 'PUT' && path === '/admin/diet') {
      bridge.diet = body;
      return send(200, { diet: body, configVersion: ++configVersion });
    }
    if (req.method === 'POST' && path === '/admin/model') {
      const modelId = (body as { modelId?: string } | undefined)?.modelId ?? '';
      if (!bridge.models.includes(modelId)) {
        return send(404, { detail: `Unknown modelId: ${modelId}` });
      }
      bridge.activeModel = modelId;
      cacheSize = 0;
      return send(200, { activeModel: modelId, cacheCleared: true });
    }
    if (req.method === 'POST' && path === '/admin/cache/clear') {
      cacheSize = 0;
      return send(200, { cacheCleared: true, cacheSize: 0 });
    }
    if (req.method === 'POST' && path === '/classify') {
      cacheSize += 1;
      const { post, diet } = body as {
        post: { text: string };
        diet: {
          rules: Record<string, string>;
          minSeverityToEnforce: number;
          customTopics?: { term: string; action: string }[];
        };
      };
      const words = post.text.toLowerCase().split(/[^\p{L}\p{N}]+/u);
      const topic = diet.customTopics?.find(({ term }) =>
        words.some((word) => word === term || word === `${term}s`),
      );
      if (topic) {
        return send(200, {
          verdict: {
            grade: 'A',
            flag: 'benign',
            action: topic.action,
            title: 'Your topic',
            explanation: `Matches your topic “${topic.term}”.`,
            healthScore: 94,
            confidence: 80,
            modelId: bridge.activeModel,
            inferenceMs: 0.2,
            topic: topic.term,
          },
        });
      }
      const harmful = RAGE_BAIT.test(post.text);
      const action =
        harmful && diet.minSeverityToEnforce <= 3 ? diet.rules.political_outrage_bait : 'allow';
      return send(200, {
        verdict: harmful
          ? {
              grade: 'E',
              flag: 'political_outrage_bait',
              action,
              title: 'Political Outrage Bait',
              explanation:
                'Frames politics with inflammatory demonization designed to provoke anger.',
              healthScore: 5,
              confidence: 84,
              modelId: bridge.activeModel,
              inferenceMs: 0.42,
            }
          : {
              grade: 'A',
              flag: 'benign',
              action: 'allow',
              title: 'High-Signal / Safe Content',
              explanation: 'No manipulative or harmful triggers detected by your local guard.',
              healthScore: 94,
              confidence: 80,
              modelId: bridge.activeModel,
              inferenceMs: 0.31,
            },
      });
    }
    send(404, { detail: 'Not Found' });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  bridge.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return bridge;
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : undefined;
}

export interface FakeSlmBridge {
  url: string;
  readonly requests: RecordedRequest[];
  close(): Promise<void>;
}

/**
 * Stand-in for ml/distil-content-guard/serve_local_mps.py (the fine-tuned Qwen3.5 model):
 * one fixed model, flat verdicts, and the user's choices as `policy: { flag: action }`.
 */
export async function startFakeSlmBridge(): Promise<FakeSlmBridge> {
  const requests: RecordedRequest[] = [];
  const server = createServer(async (req, res) => {
    const body = req.method === 'POST' ? await readJson(req) : undefined;
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    requests.push({ method: req.method ?? 'GET', path, body });
    const send = (status: number, payload: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    if (req.method === 'GET' && path === '/health') {
      return send(200, {
        status: 'ok',
        configuredModel: 'Qwen3.5-0.8B-LoRA (offline+vision)',
        device: 'mps',
        vision: true,
        slmId: 'fd206df0-7899-47f6-9781-bd35c8898c87',
      });
    }
    if (req.method === 'POST' && path === '/classify') {
      const { caption, policy } = body as { caption: string; policy?: Record<string, string> };
      const harmful = RAGE_BAIT.test(caption);
      const verdict = harmful
        ? {
            action: policy?.outrage_bait ?? 'blur',
            severity: 88,
            flags: ['outrage_bait'],
            label: 'Outrage bait',
            reason: 'Calls politicians traitors to provoke anger.',
          }
        : {
            action: 'allow',
            severity: 5,
            flags: [],
            label: 'Healthy post',
            reason: 'No triggers.',
          };
      return send(200, {
        ...verdict,
        healthScore: 100 - verdict.severity,
        usedVision: false,
        latencyMs: 612.4,
        model: 'Qwen3.5-0.8B-LoRA (mps)',
      });
    }
    send(404, { error: 'not_found' });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
