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
import {
  FINE_TUNED_MODEL_ID,
  isFineTunedModel,
  isUninstallableModel,
  MODEL_ID_PATTERN,
} from '../core/models.ts';
import { mergeSettings } from '../core/settings.ts';
import { isLooser } from '../core/strict-mode.ts';
import type { AppLock } from './app-lock.ts';
import type { BridgeClient } from './bridge-client.ts';
import type { BridgeKeeper } from './bridge-keeper.ts';
import type { ModelDownloader } from './model-downloader.ts';
import type { SettingsStore } from './settings-store.ts';

interface IpcDeps {
  store: SettingsStore;
  bridge: BridgeClient;
  downloader: ModelDownloader;
  lock: AppLock;
  /** Syncs filters and model with the bridge, also while the app is locked. */
  keeper: BridgeKeeper;
  /** Only our own renderer may call in, never a frame that navigated elsewhere. */
  isAppUrl: (url: string) => boolean;
}

export function registerIpc({ store, bridge, downloader, lock, keeper, isAppUrl }: IpcDeps): void {
  // Defense-in-depth IPC origin gate: only our own top-level renderer frame may call main IPC.
  const fromApp = (event: IpcMainInvokeEvent | IpcMainEvent) => {
    const frame = event.senderFrame;
    if (!frame || frame !== event.sender.mainFrame) return false;
    return Boolean(frame.url && isAppUrl(frame.url));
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
  handle(IPC.lockProtection, async () => keeper.protection());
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

  // ---- Settings -----------------------------------------------------------------
  handle(IPC.settingsGet, () => store.get());
  handle(IPC.settingsUpdate, async (_event, patch) => {
    if (lock.strictMode) {
      // The renderer asks for a fresh code first; this main-process check is the real security gate.
      const current = await store.get();
      const next = mergeSettings(current, patch);
      const changedBridge = next.model.bridgeUrl !== current.model.bridgeUrl;
      if ((isLooser(current.diet, next.diet) || changedBridge) && !lock.hasStepUp()) {
        throw new Error(STRICT_MODE_ERROR);
      }
    }
    const saved = await store.update(patch);
    // Sync filter settings asynchronously so saving never blocks if the local bridge is offline.
    keeper.push(saved);
    return saved;
  });

  handle(IPC.modelStatus, (): Promise<Result<ModelStatus>> => keeper.check());

  handle(IPC.modelSelect, async (_event, modelId): Promise<Result<ModelStatus>> => {
    if (typeof modelId !== 'string' || !MODEL_ID_PATTERN.test(modelId)) {
      return { ok: false, error: 'Unknown model.' };
    }
    // In strict mode, downgrading away from a fine-tuned model (e.g. to heuristic-dev) needs step-up.
    if (lock.strictMode && !isFineTunedModel(modelId) && !lock.hasStepUp()) {
      return { ok: false, error: STRICT_MODE_ERROR };
    }
    const { model } = await store.get();
    const result = await bridge.selectModel(model.bridgeUrl, modelId, lock.bridgeToken());
    if (result.ok) await store.update({ model: { modelId } });
    return result;
  });

  handle(IPC.modelClearCache, async () => {
    const { model } = await store.get();
    return bridge.clearCache(model.bridgeUrl, lock.bridgeToken());
  });

  handle(IPC.modelTest, async (_event, text) => {
    if (typeof text !== 'string' || !text.trim()) {
      return { ok: false, error: 'Paste a post to test.' };
    }
    const { model, diet } = await store.get();
    return bridge.classify(
      model.bridgeUrl,
      text.trim().slice(0, MAX_TEST_TEXT),
      diet,
      lock.bridgeToken(),
    );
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
    const switched = await bridge.selectModel(
      model.bridgeUrl,
      FINE_TUNED_MODEL_ID,
      lock.bridgeToken(),
    );
    if (switched.ok) {
      if (lock.isOpen()) await store.update({ model: { modelId: FINE_TUNED_MODEL_ID } });
      emit({ phase: 'ready', message: 'Ready!', percent: 100 });
      return switched;
    }
    emit({ phase: 'ready', message: 'Imported into Ollama. Start the bridge to activate.' });
    return switched;
  });

  handle(IPC.modelUninstall, async (_event, modelId): Promise<Result<ModelStatus>> => {
    if (typeof modelId !== 'string' || !isUninstallableModel(modelId)) {
      return { ok: false, error: 'This model cannot be uninstalled.' };
    }
    // Strict-mode boundary: removing a fine-tuned model can downgrade filtering to heuristic rules,
    // so it requires the same fresh 2FA step-up code as switching away from a fine-tuned model.
    if (lock.strictMode && isFineTunedModel(modelId) && !lock.hasStepUp()) {
      return { ok: false, error: STRICT_MODE_ERROR };
    }

    const removed = await downloader.uninstall(modelId);
    if (!removed.ok) return removed;

    const { model } = await store.get();
    const token = lock.bridgeToken();
    const before = await bridge.status(model.bridgeUrl);

    // If the removed model was active or saved, fall back to another installed fine-tuned model
    // or the built-in fast rules so filtering never gets stuck on a deleted Ollama tag.
    if (before.ok) {
      const remaining = before.data.availableModels.filter((id) => id !== modelId);
      const needsSwitch = model.modelId === modelId || before.data.activeModel === modelId;
      if (needsSwitch) {
        const fallback =
          remaining.find((id) => id === FINE_TUNED_MODEL_ID) ??
          remaining.find((id) => isFineTunedModel(id)) ??
          (remaining.includes('heuristic-dev') ? 'heuristic-dev' : (remaining[0] ?? null));
        if (fallback) {
          await bridge.selectModel(model.bridgeUrl, fallback, token);
          if (lock.isOpen()) await store.update({ model: { modelId: fallback } });
        } else if (lock.isOpen()) {
          await store.update({ model: { modelId: null } });
        }
      }
      // Clearing cache also refreshes the bridge's Ollama installed-models cache immediately.
      await bridge.clearCache(model.bridgeUrl, token);
    } else if (model.modelId === modelId && lock.isOpen()) {
      await store.update({ model: { modelId: null } });
    }

    return keeper.check();
  });
}
