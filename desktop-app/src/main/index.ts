import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  app,
  BrowserWindow,
  Menu,
  type MenuItemConstructorOptions,
  nativeTheme,
  powerMonitor,
} from 'electron';
import { IPC } from '../core/api.ts';
import { AppLock } from './app-lock.ts';
import { BridgeClient } from './bridge-client.ts';
import { BridgeKeeper } from './bridge-keeper.ts';
import { registerIpc } from './ipc.ts';
import { BridgeLockWriter, LockFileStore } from './lock-store.ts';
import { ModelDownloader } from './model-downloader.ts';
import {
  createAppUrlCheck,
  denyAllPermissions,
  enforceCspHeaders,
  lockDownWebContents,
} from './security.ts';
import { SettingsStore } from './settings-store.ts';
import {
  createRelayVerifier,
  createVonageVerifier,
  HOSTED_VERIFY_URL,
  loadVonageKeys,
  redirectVonageTo,
  type Verifier,
} from './verifier.ts';

const isMac = process.platform === 'darwin';
const devServerUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
const rendererFile = join(import.meta.dirname, '../renderer/index.html');
const preloadFile = join(import.meta.dirname, '../preload/index.cjs');
const appIconFile = join(import.meta.dirname, '../../build/icon.png');
const isAppUrl = createAppUrlCheck(devServerUrl, pathToFileURL(rendererFile).href);

// E2E tests give every app instance its own settings folder.
const userDataOverride = process.env.NUTRIGUARD_USER_DATA_DIR;
if (!app.isPackaged && userDataOverride) app.setPath('userData', userDataOverride);

/** Development and E2E only: ignored in the packaged app. */
function devOverride(name: string): string | undefined {
  return app.isPackaged ? undefined : process.env[name]?.trim() || undefined;
}

/**
 * Optional own Vonage keys come from .env.local (see .env.example): next to the app data
 * in the packaged app, the repo root or desktop-app/ in development. Never sent to the
 * renderer.
 */
function envFiles(): string[] {
  const override = devOverride('NUTRIGUARD_ENV_FILE');
  if (override) return [override];
  if (app.isPackaged) return [join(app.getPath('userData'), '.env.local')];
  const desktopDir = join(import.meta.dirname, '../..');
  return [join(desktopDir, '..', '.env.local'), join(desktopDir, '.env.local')];
}

/**
 * Who texts the codes: your own Vonage keys from .env.local if you set them, otherwise
 * Sift's hosted relay, so the app lock works out of the box.
 */
function createVerifier(): Verifier {
  const keys = loadVonageKeys(envFiles());
  // E2E: a fake Vonage on loopback; real Vonage and the relay can't be reached from a test run.
  const fakeVonage = devOverride('NUTRIGUARD_FAKE_VONAGE_URL');
  if (fakeVonage) {
    const fetchImpl = redirectVonageTo(fakeVonage);
    if (!fetchImpl) throw new Error('NUTRIGUARD_FAKE_VONAGE_URL must be a loopback http address.');
    return createVonageVerifier(keys, fetchImpl);
  }
  if (keys) return createVonageVerifier(keys);
  return createRelayVerifier(devOverride('NUTRIGUARD_VERIFY_URL') ?? HOSTED_VERIFY_URL);
}

function createAppLock(store: SettingsStore): AppLock {
  const idleOverride = Number(devOverride('NUTRIGUARD_IDLE_LOCK_MS'));
  return new AppLock({
    persistence: new LockFileStore(join(app.getPath('userData'), 'lock.json')),
    verifier: createVerifier(),
    strictStore: store,
    // Shared with the local bridge, which enforces strict mode on PUT /admin/diet.
    bridgeLock: new BridgeLockWriter(
      devOverride('NUTRIGUARD_DESKTOP_LOCK_PATH') ??
        join(homedir(), '.nutriguard', 'desktop-lock.json'),
    ),
    ...(idleOverride > 0 && { idleLockMs: idleOverride }),
    onChange: (status) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC.lockChanged, status);
      }
    },
  });
}

// Enforce OS-level Chromium sandboxing globally before creating any BrowserWindow.
app.setName('Sift');
app.enableSandbox();
lockDownWebContents(isAppUrl);

let mainWindow: BrowserWindow | null = null;
let appLock: AppLock | null = null;
let bridgeKeeper: BridgeKeeper | null = null;
let quitting = false;

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1040,
    height: 740,
    minWidth: 840,
    minHeight: 560,
    show: false,
    title: 'Sift',
    icon: appIconFile,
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
    // macOS keeps running without a window: reopening it asks for the password again.
    appLock?.lock();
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
          label: 'Sift Help',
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

  void app
    .whenReady()
    .then(async () => {
      app.setAppUserModelId('dev.nutriguard.desktop');
      if (isMac && app.dock) {
        try {
          app.dock.setIcon(appIconFile);
        } catch {
          // Ignore dock icon errors in headless test environments.
        }
      }
      denyAllPermissions();
      enforceCspHeaders(devServerUrl);
      buildMenu();
      const store = new SettingsStore(join(app.getPath('userData'), 'settings.json'));
      const lock = createAppLock(store);
      await lock.init();
      appLock = lock;
      powerMonitor.on('lock-screen', () => lock.lock());
      powerMonitor.on('suspend', () => lock.lock());
      const bridge = new BridgeClient();
      // Filters stay applied while locked: the extension filters through the bridge, and
      // this keeps the bridge's filters and model in step with the saved settings.
      const keeper = new BridgeKeeper(store, bridge, () => lock.bridgeToken());
      bridgeKeeper = keeper;
      keeper.start();
      registerIpc({
        store,
        bridge,
        downloader: new ModelDownloader({ modelsDir: join(app.getPath('userData'), 'models') }),
        lock,
        keeper,
        isAppUrl,
      });
      mainWindow = createWindow();

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
      });
    })
    .catch((err) => {
      console.error('[Sift] startup failed:', err);
      app.exit(1);
    });

  // Flush `unlockedUntil: 0` to desktop-lock.json on quit so the bridge locks immediately
  // rather than waiting out the 90 s lease window.
  app.on('before-quit', (event) => {
    bridgeKeeper?.stop();
    if (quitting || !appLock?.configured) {
      appLock?.dispose();
      return;
    }
    event.preventDefault();
    quitting = true;
    void appLock.lockAndFlush().finally(() => app.quit());
  });

  app.on('window-all-closed', () => {
    if (!isMac) app.quit();
  });
}
