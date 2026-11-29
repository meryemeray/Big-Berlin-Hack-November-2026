import { contextBridge, ipcRenderer } from 'electron';
import { IPC, type ModelDownloadProgress, type NutriGuardApi } from '../core/api.ts';
import type { LockStatus } from '../core/lock.ts';

// Security boundary (contextIsolation + sandbox):
// The renderer gets this narrow typed bridge and nothing else — no Node APIs, no raw
// `ipcRenderer`, and no filesystem/network primitives. Why: even if a renderer bug existed,
// it could never read ~/.nutriguard/lock.json, forge HMAC tokens, or bypass main-process
// 2FA lock checks.
const api: NutriGuardApi = {
  platform: process.platform,
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet),
    update: (patch) => ipcRenderer.invoke(IPC.settingsUpdate, patch),
  },
  model: {
    status: () => ipcRenderer.invoke(IPC.modelStatus),
    select: (modelId) => ipcRenderer.invoke(IPC.modelSelect, modelId),
    clearCache: () => ipcRenderer.invoke(IPC.modelClearCache),
    test: (text) => ipcRenderer.invoke(IPC.modelTest, text),
    downloadFineTuned: () => ipcRenderer.invoke(IPC.modelDownload),
    uninstall: (modelId) => ipcRenderer.invoke(IPC.modelUninstall, modelId),
    onDownloadProgress: (listener) => {
      ipcRenderer.on(IPC.modelDownloadProgress, (_event, progress: ModelDownloadProgress) =>
        listener(progress),
      );
    },
  },
  lock: {
    status: () => ipcRenderer.invoke(IPC.lockStatus),
    protection: () => ipcRenderer.invoke(IPC.lockProtection),
    beginSetup: () => ipcRenderer.invoke(IPC.lockBeginSetup),
    dismissSetup: () => ipcRenderer.invoke(IPC.lockDismissSetup),
    submitSetup: (password, phone) => ipcRenderer.invoke(IPC.lockSubmitSetup, password, phone),
    cancelSetupStep: () => ipcRenderer.invoke(IPC.lockCancelSetupStep),
    finishSetup: (code) => ipcRenderer.invoke(IPC.lockFinishSetup, code),
    unlock: (password) => ipcRenderer.invoke(IPC.lockUnlock, password),
    sendCode: () => ipcRenderer.invoke(IPC.lockSendCode),
    verifyCode: (kind, code) => ipcRenderer.invoke(IPC.lockVerifyCode, kind, code),
    lockNow: () => ipcRenderer.invoke(IPC.lockNow),
    beginStepUp: () => ipcRenderer.invoke(IPC.lockBeginStepUp),
    cancelStepUp: () => ipcRenderer.invoke(IPC.lockCancelStepUp),
    setStrictMode: (on) => ipcRenderer.invoke(IPC.lockSetStrictMode, on),
    newBackupCodes: () => ipcRenderer.invoke(IPC.lockNewBackupCodes),
    remove: () => ipcRenderer.invoke(IPC.lockRemove),
    activity: () => ipcRenderer.send(IPC.lockActivity),
    onChange: (listener) => {
      ipcRenderer.on(IPC.lockChanged, (_event, status: LockStatus) => listener(status));
    },
  },
  onShowHelp: (listener) => {
    ipcRenderer.on(IPC.showHelp, () => listener());
  },
};

contextBridge.exposeInMainWorld('nutriguard', api);
