import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import {
  IPC,
  LOCK_CHANNELS,
  MAX_TEST_TEXT,
  type ModelDownloadProgress,
  type ModelStatus,
  type Result,
} from '../core/api.ts';
import { LOCKED_ERROR, STRICT_MODE_ERROR } from '../core/lock.ts';
import { FINE_TUNED_MODEL_ID, MODEL_ID_PATTERN } from '../core/models.ts';
import { mergeSettings } from '../core/settings.ts';
import { isLooser } from '../core/strict-mode.ts';
import type { AppLock } from './app-lock.ts';
import type { BridgeClient } from './bridge-client.ts';
import type { ModelDownloader } from './model-downloader.ts';
import type { SettingsStore } from './settings-store.ts';

interface IpcDeps {
  store: SettingsStore;
  bridge: BridgeClient;
  downloader: ModelDownloader;
  lock: AppLock;
  /** Only our own renderer may call in, never a frame that navigated elsewhere. */
  isAppUrl: (url: string) => boolean;
}

export function registerIpc({ store, bridge, downloader, lock, isAppUrl }: IpcDeps): void {
  let syncedBridgeUrl: string | null = null;

  const fromApp = (event: IpcMainInvokeEvent | IpcMainEvent) => {
    const url = event.senderFrame?.url;
    return Boolean(url && isAppUrl(url));
  };

  const handle = (
    channel: string,
    handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<unknown>,
  ) => {
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      if (!fromApp(event)) throw new Error('Blocked IPC from an untrusted frame.');
      // Filters, model and settings are off limits until the lock is open.
      if (!LOCK_CHANNELS.has(channel) && !lock.isOpen()) throw new Error(LOCKED_ERROR);
      return handler(event, ...args);
    });
  };

  // ---- App lock ---------------------------------------------------------------
  handle(IPC.lockStatus, async () => lock.status());
  handle(IPC.lockBeginSetup, () => lock.beginSetup());
  handle(IPC.lockDismissSetup, () => lock.dismissSetup());
  handle(IPC.lockSubmitSetup, (_event, password, phone) => lock.submitSetup(password, phone));
  handle(IPC.lockCancelSetupStep, () => lock.cancelSetupStep());
  handle(IPC.lockFinishSetup, (_event, code) => lock.finishSetup(code));
  handle(IPC.lockUnlock, (_event, password) => lock.unlock(password));
  handle(IPC.lockSendCode, () => lock.sendCode());
  handle(IPC.lockVerifyCode, (_event, kind, code) => lock.verifyCode(kind, code));
  handle(IPC.lockNow, async () => {
    lock.lock();
    return { ok: true, status: lock.status() };
  });
  handle(IPC.lockBeginStepUp, () => lock.beginStepUp());
  handle(IPC.lockCancelStepUp, () => lock.cancelStepUp());
  handle(IPC.lockSetStrictMode, (_event, on) => lock.setStrictMode(on));
  handle(IPC.lockNewBackupCodes, () => lock.newBackupCodes());
  handle(IPC.lockRemove, () => lock.removeLock());
  ipcMain.on(IPC.lockActivity, (event) => {
    if (fromApp(event)) lock.touch();
  });

  /** Signed so the bridge takes it even in strict mode (see ml/desktop_lock.py). */
  const pushDiet = (bridgeUrl: string, diet: Parameters<BridgeClient['pushDiet']>[1]) =>
    bridge.pushDiet(bridgeUrl, diet, lock.bridgeToken());

  // ---- Settings -----------------------------------------------------------------
  handle(IPC.settingsGet, () => store.get());
  handle(IPC.settingsUpdate, async (_event, patch) => {
    if (lock.strictMode) {
      // The renderer asks for a fresh code first; this is the check that counts.
      const current = await store.get();
      if (isLooser(current.diet, mergeSettings(current, patch).diet) && !lock.hasStepUp()) {
        throw new Error(STRICT_MODE_ERROR);
      }
    }
    const saved = await store.update(patch);
    // Sync filter settings asynchronously so saving never blocks if the local bridge is offline.
    void pushDiet(saved.model.bridgeUrl, saved.diet)
      .then((res) => {
        syncedBridgeUrl = res.ok && res.data.synced ? saved.model.bridgeUrl : null;
      })
      .catch(() => {
        syncedBridgeUrl = null;
      });
    return saved;
  });

  handle(IPC.modelStatus, async (): Promise<Result<ModelStatus>> => {
    const { model, diet } = await store.get();
    const status = await bridge.status(model.bridgeUrl);
    if (!status.ok) {
      syncedBridgeUrl = null;
      return status;
    }

    // Push the saved diet once on startup and whenever the bridge comes back online.
    if (syncedBridgeUrl !== model.bridgeUrl) {
      syncedBridgeUrl = model.bridgeUrl;
      void pushDiet(model.bridgeUrl, diet).catch(() => undefined);
    }

    // The bridge only keeps its active model in memory: re-apply the user's pick after a restart.
    const wanted = model.modelId;
    if (
      wanted &&
      wanted !== status.data.activeModel &&
      status.data.availableModels.includes(wanted)
    ) {
      return bridge.selectModel(model.bridgeUrl, wanted);
    }
    return status;
  });

  handle(IPC.modelSelect, async (_event, modelId): Promise<Result<ModelStatus>> => {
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

  handle(IPC.modelTest, async (_event, text) => {
    if (typeof text !== 'string' || !text.trim()) {
      return { ok: false, error: 'Paste a post to test.' };
    }
    const { model, diet } = await store.get();
    return bridge.classify(model.bridgeUrl, text.trim().slice(0, MAX_TEST_TEXT), diet);
  });

  handle(IPC.modelDownload, async (event): Promise<Result<ModelStatus>> => {
    const emit = (progress: ModelDownloadProgress) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send(IPC.modelDownloadProgress, progress);
      }
    };

    const installed = await downloader.install(emit);
    if (!installed.ok) {
      emit({ phase: 'error', message: installed.error });
      return installed;
    }

    emit({ phase: 'switching', message: 'Activating fine-tuned LFM2.5-350M…' });
    const { model } = await store.get();
    const switched = await bridge.selectModel(model.bridgeUrl, FINE_TUNED_MODEL_ID);
    if (switched.ok) {
      await store.update({ model: { modelId: FINE_TUNED_MODEL_ID } });
      emit({ phase: 'ready', message: 'Ready!', percent: 100 });
      return switched;
    }
    emit({ phase: 'ready', message: 'Imported into Ollama. Start the bridge to activate.' });
    return switched;
  });
}
