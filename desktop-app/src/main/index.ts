import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, Menu, type MenuItemConstructorOptions, nativeTheme } from 'electron';
import { IPC } from '../core/api.ts';
import { BridgeClient } from './bridge-client.ts';
import { registerIpc } from './ipc.ts';
import { ModelDownloader } from './model-downloader.ts';
import { createAppUrlCheck, denyAllPermissions, lockDownWebContents } from './security.ts';
import { SettingsStore } from './settings-store.ts';

const isMac = process.platform === 'darwin';
const devServerUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
const rendererFile = join(import.meta.dirname, '../renderer/index.html');
const preloadFile = join(import.meta.dirname, '../preload/index.cjs');
const isAppUrl = createAppUrlCheck(devServerUrl, pathToFileURL(rendererFile).href);

// E2E tests give every app instance its own settings folder.
const userDataOverride = process.env.NUTRIGUARD_USER_DATA_DIR;
if (!app.isPackaged && userDataOverride) app.setPath('userData', userDataOverride);

app.enableSandbox();
lockDownWebContents(isAppUrl);

let mainWindow: BrowserWindow | null = null;

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1040,
    height: 740,
    minWidth: 840,
    minHeight: 560,
    show: false,
    title: 'NutriGuard',
    autoHideMenuBar: true,
    // macOS: native frosted sidebar under a transparent page. Elsewhere: solid theme color.
    backgroundColor: isMac ? '#00000000' : nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#f5f5f7',
    ...(isMac && {
      titleBarStyle: 'hiddenInset' as const,
      trafficLightPosition: { x: 18, y: 18 },
      vibrancy: 'sidebar' as const,
      visualEffectState: 'followWindow' as const,
    }),
    webPreferences: {
      preload: preloadFile,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  if (devServerUrl) void win.loadURL(devServerUrl);
  else void win.loadFile(rendererFile);
  return win;
}

/** Brings the window up (reopening it on macOS if it was closed) and shows the Help page. */
function openHelp(): void {
  if (!mainWindow) mainWindow = createWindow();
  const win = mainWindow;
  const send = () => win.webContents.send(IPC.showHelp);
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
  else send();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function buildMenu(): void {
  const template: MenuItemConstructorOptions[] = [
    isMac ? { role: 'appMenu' } : { role: 'fileMenu' },
    { role: 'editMenu' },
    ...(app.isPackaged ? [] : [{ role: 'viewMenu' } as const]),
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        {
          id: 'open-help',
          label: 'NutriGuard Help',
          accelerator: isMac ? 'Cmd+?' : 'F1',
          click: openHelp,
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  void app.whenReady().then(() => {
    app.setAppUserModelId('dev.nutriguard.desktop');
    denyAllPermissions();
    buildMenu();
    registerIpc({
      store: new SettingsStore(join(app.getPath('userData'), 'settings.json')),
      bridge: new BridgeClient(),
      downloader: new ModelDownloader({ modelsDir: join(app.getPath('userData'), 'models') }),
      isAppUrl,
    });
    mainWindow = createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (!isMac) app.quit();
  });
}
