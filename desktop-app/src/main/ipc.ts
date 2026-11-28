import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { IPC, MAX_TEST_TEXT, type ModelStatus, type Result } from '../core/api.ts';
import { MODEL_ID_PATTERN } from '../core/models.ts';
import type { BridgeClient } from './bridge-client.ts';
import type { SettingsStore } from './settings-store.ts';

interface IpcDeps {
  store: SettingsStore;
  bridge: BridgeClient;
  /** Only our own renderer may call in, never a frame that navigated elsewhere. */
  isAppUrl: (url: string) => boolean;
}

export function registerIpc({ store, bridge, isAppUrl }: IpcDeps): void {
  const handle = (channel: string, handler: (...args: unknown[]) => Promise<unknown>) => {
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      const url = event.senderFrame?.url;
      if (!url || !isAppUrl(url)) throw new Error('Blocked IPC from an untrusted frame.');
      return handler(...args);
    });
  };

  handle(IPC.settingsGet, () => store.get());
  handle(IPC.settingsUpdate, (patch) => store.update(patch));

  handle(IPC.modelStatus, async (): Promise<Result<ModelStatus>> => {
    const { model } = await store.get();
    const status = await bridge.status(model.bridgeUrl);
    // The bridge only keeps its active model in memory: re-apply the user's pick after a restart.
    const wanted = model.modelId;
    if (
      status.ok &&
      wanted &&
      wanted !== status.data.activeModel &&
      status.data.availableModels.includes(wanted)
    ) {
      return bridge.selectModel(model.bridgeUrl, wanted);
    }
    return status;
  });

  handle(IPC.modelSelect, async (modelId): Promise<Result<ModelStatus>> => {
    if (typeof modelId !== 'string' || !MODEL_ID_PATTERN.test(modelId)) {
      return { ok: false, error: 'Unknown model.' };
    }
    const { model } = await store.get();
    const result = await bridge.selectModel(model.bridgeUrl, modelId);
    if (result.ok) await store.update({ model: { modelId } });
    return result;
  });

  handle(IPC.modelClearCache, async () => {
    const { model } = await store.get();
    return bridge.clearCache(model.bridgeUrl);
  });

  handle(IPC.modelTest, async (text) => {
    if (typeof text !== 'string' || !text.trim()) {
      return { ok: false, error: 'Paste a post to test.' };
    }
    const { model, diet } = await store.get();
    return bridge.classify(model.bridgeUrl, text.trim().slice(0, MAX_TEST_TEXT), diet);
  });
}
