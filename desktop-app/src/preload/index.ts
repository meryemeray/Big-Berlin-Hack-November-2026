import { contextBridge, ipcRenderer } from 'electron';
import { IPC, type ModelDownloadProgress, type NutriGuardApi } from '../core/api.ts';

// The renderer gets this narrow API and nothing else: no Node, no raw ipcRenderer.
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
    onDownloadProgress: (listener) => {
      ipcRenderer.on(IPC.modelDownloadProgress, (_event, progress: ModelDownloadProgress) =>
        listener(progress),
      );
    },
  },
  onShowHelp: (listener) => {
    ipcRenderer.on(IPC.showHelp, () => listener());
  },
};

contextBridge.exposeInMainWorld('nutriguard', api);
