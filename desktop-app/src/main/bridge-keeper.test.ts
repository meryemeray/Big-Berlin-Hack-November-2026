import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelStatus, Result } from '../core/api.ts';
import { type AppSettings, defaultSettings } from '../core/settings.ts';
import { BridgeKeeper } from './bridge-keeper.ts';

const BRIDGE = 'http://127.0.0.1:8787';

function fakeBridge(activeModel: string) {
  const state = { online: true, activeModel };
  const status = (): Result<ModelStatus> =>
    state.online
      ? {
          ok: true,
          data: {
            bridgeUrl: BRIDGE,
            kind: 'registry',
            activeModel: state.activeModel,
            backend: 'ollama',
            availableModels: ['heuristic-dev', 'base-lfm2-350m'],
            canSwitch: true,
            cacheSize: 0,
          },
        }
      : { ok: false, error: 'offline' };
  return {
    state,
    status: vi.fn(async () => status()),
    pushDiet: vi.fn(async () => ({ ok: true as const, data: { synced: true } })),
    selectModel: vi.fn(async (_url: string, id: string) => {
      state.activeModel = id;
      return status();
    }),
  };
}

function settings(modelId: string | null): AppSettings {
  const base = defaultSettings();
  return { ...base, model: { bridgeUrl: BRIDGE, modelId } };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('BridgeKeeper', () => {
  it('pushes the saved filters once, signed, and re-applies the chosen model', async () => {
    const bridge = fakeBridge('heuristic-dev');
    const saved = settings('base-lfm2-350m');
    const keeper = new BridgeKeeper({ get: async () => saved }, bridge, () => 'token');

    const first = await keeper.check();
    expect(first.ok && first.data.activeModel).toBe('base-lfm2-350m');
    expect(bridge.pushDiet).toHaveBeenCalledWith(BRIDGE, saved.diet, 'token');

    await keeper.check();
    expect(bridge.pushDiet).toHaveBeenCalledTimes(1);
    expect(bridge.selectModel).toHaveBeenCalledTimes(1);
  });

  it('pushes again and re-selects the model after the bridge restarts', async () => {
    const bridge = fakeBridge('base-lfm2-350m');
    const keeper = new BridgeKeeper(
      { get: async () => settings('base-lfm2-350m') },
      bridge,
      () => null,
    );
    await keeper.check();
    bridge.state.online = false;
    expect((await keeper.check()).ok).toBe(false);
    bridge.state.online = true;
    bridge.state.activeModel = 'heuristic-dev'; // a restarted bridge forgets the pick
    await keeper.check();
    expect(bridge.pushDiet).toHaveBeenCalledTimes(2);
    expect(bridge.state.activeModel).toBe('base-lfm2-350m');
  });

  it('tells the lock screen whether filtering keeps going', async () => {
    const bridge = fakeBridge('heuristic-dev');
    const keeper = new BridgeKeeper({ get: async () => settings(null) }, bridge, () => null);
    expect(keeper.protection()).toBe('checking');
    await keeper.check();
    expect(keeper.protection()).toBe('on');
    bridge.state.online = false;
    await keeper.check();
    expect(keeper.protection()).toBe('offline');
  });

  it('keeps checking in the background, locked or not', async () => {
    const bridge = fakeBridge('heuristic-dev');
    const keeper = new BridgeKeeper({ get: async () => settings(null) }, bridge, () => null);
    keeper.start(15_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(bridge.status).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(bridge.status).toHaveBeenCalledTimes(3);
    keeper.stop();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(bridge.status).toHaveBeenCalledTimes(3);
  });
});
