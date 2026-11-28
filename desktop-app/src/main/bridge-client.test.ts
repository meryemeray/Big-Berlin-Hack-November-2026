import { describe, expect, it, vi } from 'vitest';
import { defaultSettings } from '../core/settings.ts';
import { BridgeClient } from './bridge-client.ts';

const BRIDGE = 'http://127.0.0.1:8787';

function respond(status: number, body: unknown): Response {
  return new Response(body === undefined ? 'not json' : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const HEALTH = {
  status: 'ok',
  activeModel: 'heuristic-dev',
  backend: 'heuristic',
  availableModels: ['heuristic-dev', 'distil-lfm2-350m-v1', 42],
  cacheSize: 7,
  offline: true,
};

describe('BridgeClient', () => {
  it('reads /health and drops invalid model ids', async () => {
    const fetchMock = vi.fn(async () => respond(200, HEALTH));
    const result = await new BridgeClient(fetchMock).status(BRIDGE);
    expect(result).toEqual({
      ok: true,
      data: {
        bridgeUrl: BRIDGE,
        activeModel: 'heuristic-dev',
        backend: 'heuristic',
        availableModels: ['heuristic-dev', 'distil-lfm2-350m-v1'],
        cacheSize: 7,
      },
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.href).toBe(`${BRIDGE}/health`);
    expect(init.redirect).toBe('error');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('switches models, then re-reads health', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respond(200, { activeModel: 'distil-lfm2-350m-v1' }))
      .mockResolvedValueOnce(respond(200, { ...HEALTH, activeModel: 'distil-lfm2-350m-v1' }));
    const result = await new BridgeClient(fetchMock).selectModel(BRIDGE, 'distil-lfm2-350m-v1');
    expect(result.ok && result.data.activeModel).toBe('distil-lfm2-350m-v1');
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.pathname).toBe('/admin/model');
    expect(JSON.parse(String(init.body))).toEqual({ modelId: 'distil-lfm2-350m-v1' });
  });

  it('reports the server error detail', async () => {
    const fetchMock = vi.fn(async () => respond(404, { detail: 'Unknown modelId: nope' }));
    const result = await new BridgeClient(fetchMock).selectModel(BRIDGE, 'nope');
    expect(result).toEqual({
      ok: false,
      error: 'The model server answered 404: Unknown modelId: nope',
    });
  });

  it('explains when the bridge is down or slow', async () => {
    const down = new BridgeClient(vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    expect(await down.status(BRIDGE)).toEqual({
      ok: false,
      error: `Can't reach the model at ${BRIDGE}. Is it running?`,
    });
    const slow = new BridgeClient(
      vi.fn().mockRejectedValue(new DOMException('timed out', 'TimeoutError')),
    );
    expect(await slow.status(BRIDGE)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/in time/),
    });
  });

  it('rejects responses that are not what the bridge sends', async () => {
    const notJson = new BridgeClient(vi.fn(async () => respond(200, undefined)));
    expect(await notJson.status(BRIDGE)).toMatchObject({ ok: false });
    const wrongShape = new BridgeClient(vi.fn(async () => respond(200, { hello: 'world' })));
    expect(await wrongShape.status(BRIDGE)).toMatchObject({ ok: false });
  });

  it('classifies with the saved diet and validates the verdict', async () => {
    const verdict = {
      grade: 'E',
      action: 'blur',
      title: 'Political Outrage Bait',
      explanation: 'Frames politics with inflammatory demonization.',
      healthScore: 104,
      confidence: 84,
      modelId: 'heuristic-dev',
      inferenceMs: 0.4,
    };
    const fetchMock = vi.fn(async () => respond(200, { verdict, perception: {} }));
    const diet = defaultSettings().diet;
    const result = await new BridgeClient(fetchMock).classify(BRIDGE, 'some post', diet);
    expect(result).toEqual({ ok: true, data: { ...verdict, healthScore: 100 } });

    const [, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.post).toMatchObject({ text: 'some post', platform: 'other' });
    expect(body.diet).toEqual(diet);
  });

  it('rejects a verdict with an unknown action', async () => {
    const fetchMock = vi.fn(async () =>
      respond(200, {
        verdict: { grade: 'E', action: 'delete', title: 't', explanation: 'e', healthScore: 1 },
      }),
    );
    const result = await new BridgeClient(fetchMock).classify(BRIDGE, 'x', defaultSettings().diet);
    expect(result).toMatchObject({ ok: false });
  });
});
