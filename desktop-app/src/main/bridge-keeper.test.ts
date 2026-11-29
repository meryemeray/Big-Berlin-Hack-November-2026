import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelStatus, Result } from '../core/api.ts';
import { FINE_TUNED_MODEL_ID } from '../core/models.ts';
import { type AppSettings, defaultSettings } from '../core/settings.ts';
import { BridgeKeeper } from './bridge-keeper.ts';

const BRIDGE = 'http://127.0.0.1:8787';

function fakeBridge(
  activeModel: string,
  availableModels: string[] = ['heuristic-dev', 'base-lfm2-350m'],
) {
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
            availableModels,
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

  it('moves off an active model that is no longer installed', async () => {
    // e.g. uninstalled while the bridge was unreachable, so the saved pick was cleared
    const bridge = fakeBridge('distil-lfm2-350m-v6', ['heuristic-dev', 'base-lfm2-350m']);
    const keeper = new BridgeKeeper({ get: async () => settings(null) }, bridge, () => 'token');
    const result = await keeper.check();
    expect(bridge.selectModel).toHaveBeenCalledWith(BRIDGE, 'heuristic-dev', 'token');
    expect(result.ok && result.data.activeModel).toBe('heuristic-dev');

    await keeper.check();
    expect(bridge.selectModel).toHaveBeenCalledTimes(1);
  });

  it('prefers another installed fine-tuned model when the active one disappears', async () => {
    const bridge = fakeBridge('distil-lfm2-350m-v6', ['heuristic-dev', 'distil-lfm25-12b-v7']);
    const keeper = new BridgeKeeper({ get: async () => settings(null) }, bridge, () => null);
    await keeper.check();
    expect(bridge.state.activeModel).toBe('distil-lfm25-12b-v7');
  });

  it('switches to the latest fine-tuned model once it is installed', async () => {
    const bridge = fakeBridge('distil-lfm2-350m-v2', [
      'heuristic-dev',
      'distil-lfm2-350m-v2',
      FINE_TUNED_MODEL_ID,
    ]);
    const keeper = new BridgeKeeper(
      { get: async () => settings('distil-lfm2-350m-v2') },
      bridge,
      () => null,
    );
    const result = await keeper.check();
    expect(result.ok && result.data.activeModel).toBe(FINE_TUNED_MODEL_ID);
    expect(bridge.selectModel).toHaveBeenCalledWith(BRIDGE, FINE_TUNED_MODEL_ID, null);
  });

  it('keeps an older fine-tuned pick while the latest is not installed', async () => {
    const bridge = fakeBridge('distil-lfm2-350m-v2', ['heuristic-dev', 'distil-lfm2-350m-v2']);
    const keeper = new BridgeKeeper(
      { get: async () => settings('distil-lfm2-350m-v2') },
      bridge,
      () => null,
    );
    await keeper.check();
    expect(bridge.selectModel).not.toHaveBeenCalled();
    expect(bridge.state.activeModel).toBe('distil-lfm2-350m-v2');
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
