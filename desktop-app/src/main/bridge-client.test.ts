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

/** A fetch mock that answers by path, e.g. { '/health': HEALTH, '/classify': {...} }. */
function routes(byPath: Record<string, unknown>) {
  return vi.fn(async (input: string | URL | Request) => {
    const path = new URL(input instanceof Request ? input.url : input).pathname;
    return respond(200, byPath[path]);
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
        kind: 'registry',
        activeModel: 'heuristic-dev',
        backend: 'heuristic',
        availableModels: ['heuristic-dev', 'distil-lfm2-350m-v1'],
        canSwitch: true,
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
    const fetchMock = routes({ '/health': HEALTH, '/classify': { verdict, perception: {} } });
    const diet = defaultSettings().diet;
    const result = await new BridgeClient(fetchMock).classify(BRIDGE, 'some post', diet);
    expect(result).toEqual({ ok: true, data: { ...verdict, healthScore: 100 } });

    const [, init] = fetchMock.mock.calls[1] as unknown as [URL, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.post).toMatchObject({ text: 'some post', platform: 'other' });
    const expectedDiet = { ...diet };
    delete (expectedDiet as { strictModeLocked?: boolean }).strictModeLocked;
    expect(body.diet).toEqual(expectedDiet);
    expect(body.diet).not.toHaveProperty('strictModeLocked');
  });

  it('rejects a verdict with an unknown action', async () => {
    const fetchMock = routes({
      '/health': HEALTH,
      '/classify': {
        verdict: { grade: 'E', action: 'delete', title: 't', explanation: 'e', healthScore: 1 },
      },
    });
    const result = await new BridgeClient(fetchMock).classify(BRIDGE, 'x', defaultSettings().diet);
    expect(result).toMatchObject({ ok: false });
  });

  describe('the fine-tuned model bridge (ml/distil-content-guard)', () => {
    const SLM_HEALTH = {
      status: 'ok',
      configuredModel: 'Qwen3.5-0.8B-LoRA (offline+vision)',
      device: 'mps',
      vision: true,
      slmId: 'fd206df0-7899-47f6-9781-bd35c8898c87',
    };

    it('reads its health as a single, fixed model', async () => {
      const result = await new BridgeClient(vi.fn(async () => respond(200, SLM_HEALTH))).status(
        BRIDGE,
      );
      expect(result).toEqual({
        ok: true,
        data: {
          bridgeUrl: BRIDGE,
          kind: 'slm',
          activeModel: 'Qwen3.5-0.8B-LoRA (offline+vision)',
          backend: 'mps',
          availableModels: ['Qwen3.5-0.8B-LoRA (offline+vision)'],
          canSwitch: false,
          cacheSize: null,
        },
      });
    });

    it('sends the extension-style signal with the filters as a policy', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(respond(200, SLM_HEALTH))
        .mockResolvedValueOnce(
          respond(200, {
            action: 'skip',
            severity: 88,
            flags: ['outrage_bait'],
            label: 'Outrage bait',
            reason: 'Calls politicians traitors to provoke anger.',
            healthScore: 12,
            latencyMs: 640.2,
            model: 'Qwen3.5-0.8B-LoRA (mps)',
          }),
        );
      const diet = defaultSettings().diet;
      const result = await new BridgeClient(fetchMock).classify(BRIDGE, 'some post', diet);
      expect(result).toEqual({
        ok: true,
        data: {
          grade: null,
          action: 'skip',
          title: 'Outrage bait',
          explanation: 'Calls politicians traitors to provoke anger.',
          healthScore: 12,
          confidence: null,
          modelId: 'Qwen3.5-0.8B-LoRA (mps)',
          inferenceMs: 640.2,
        },
      });
      const [, init] = fetchMock.mock.calls[1] as [URL, RequestInit];
      const body = JSON.parse(String(init.body));
      expect(body).toMatchObject({ caption: 'some post', altText: [], platform: 'instagram' });
      expect(body.policy).toMatchObject({ outrage_bait: 'blur', scam_fomo: 'skip' });
      expect(body).not.toHaveProperty('diet');
    });

    it('refuses to switch models or clear a cache it doesn’t have', async () => {
      const fetchMock = vi.fn(async () => respond(200, SLM_HEALTH));
      const client = new BridgeClient(fetchMock);
      await client.status(BRIDGE);
      expect(await client.selectModel(BRIDGE, 'heuristic-dev')).toMatchObject({ ok: false });
      expect(await client.clearCache(BRIDGE)).toMatchObject({ ok: false });
      expect(await client.pushDiet(BRIDGE, defaultSettings().diet)).toEqual({
        ok: true,
        data: { synced: false },
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('pushDiet', () => {
    it('sends PUT /admin/diet with strict loopback and without strictModeLocked', async () => {
      const diet = {
        ...defaultSettings().diet,
        allowlistedAuthors: ['jane.doe'],
        strictModeLocked: true,
        alwaysShowFollowing: false,
        customTopics: [{ term: 'cat', action: 'skip' as const }],
        maxGrade: 'C' as const,
      };
      const fetchMock = vi.fn(async () => respond(200, { diet }));
      const result = await new BridgeClient(fetchMock).pushDiet(BRIDGE, diet);

      expect(result).toEqual({ ok: true, data: { synced: true } });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
      expect(url.href).toBe(`${BRIDGE}/admin/diet`);
      expect(init.method).toBe('PUT');
      expect(init.redirect).toBe('error');
      expect(init.signal).toBeInstanceOf(AbortSignal);
      const sent = JSON.parse(String(init.body));
      expect(sent).toEqual({
        preset: diet.preset,
        rules: diet.rules,
        minSeverityToEnforce: diet.minSeverityToEnforce,
        allowlistedAuthors: ['jane.doe'],
        // The extension gets "people I follow" and your topics through the bridge too.
        alwaysShowFollowing: false,
        customTopics: [{ term: 'cat', action: 'skip' }],
        maxGrade: 'C',
      });
      expect(sent).not.toHaveProperty('strictModeLocked');
    });

    it('refuses non-loopback bridge URLs without making a network request', async () => {
      const fetchMock = vi.fn(async () => respond(200, { ok: true }));
      const client = new BridgeClient(fetchMock);
      for (const badUrl of [
        'https://example.com',
        'http://192.168.1.5:8787',
        'http://127.0.0.1@evil.com:8787',
        'not a url',
      ]) {
        const res = await client.pushDiet(badUrl, defaultSettings().diet);
        expect(res.ok).toBe(false);
      }
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('no-ops gracefully when the bridge is offline or times out', async () => {
      const offline = new BridgeClient(vi.fn().mockRejectedValue(new TypeError('fetch failed')));
      expect(await offline.pushDiet(BRIDGE, defaultSettings().diet)).toEqual({
        ok: true,
        data: { synced: false },
      });

      const slow = new BridgeClient(
        vi.fn().mockRejectedValue(new DOMException('timed out', 'TimeoutError')),
      );
      expect(await slow.pushDiet(BRIDGE, defaultSettings().diet)).toEqual({
        ok: true,
        data: { synced: false },
      });
    });

    it('no-ops gracefully when an older bridge returns 404 or 405', async () => {
      const notFound = new BridgeClient(vi.fn(async () => respond(404, { detail: 'Not Found' })));
      expect(await notFound.pushDiet(BRIDGE, defaultSettings().diet)).toEqual({
        ok: true,
        data: { synced: false },
      });

      const notAllowed = new BridgeClient(
        vi.fn(async () => respond(405, { detail: 'Method Not Allowed' })),
      );
      expect(await notAllowed.pushDiet(BRIDGE, defaultSettings().diet)).toEqual({
        ok: true,
        data: { synced: false },
      });
    });

    it('caps allowlistedAuthors at 100 entries on the wire', async () => {
      const fetchMock = vi.fn(async () => respond(200, { diet: {} }));
      const diet = {
        ...defaultSettings().diet,
        allowlistedAuthors: Array.from({ length: 130 }, (_, i) => `user${i}`),
      };
      const result = await new BridgeClient(fetchMock).pushDiet(BRIDGE, diet);
      expect(result).toEqual({ ok: true, data: { synced: true } });
      const [, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
      expect(JSON.parse(String(init.body)).allowlistedAuthors).toHaveLength(100);
    });

    it('surfaces 422 validation errors cleanly', async () => {
      const fetchMock = vi.fn(async () => respond(422, { detail: 'Invalid action' }));
      const result = await new BridgeClient(fetchMock).pushDiet(BRIDGE, defaultSettings().diet);
      expect(result).toEqual({
        ok: false,
        error: 'The model server answered 422: Invalid action',
      });
    });
  });
});
