import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';

const MAIN_ENTRY = resolve(import.meta.dirname, '../out/main/index.js');
/** Nothing listens on the discard port: Vonage is "offline" unless a test starts a fake. */
const NO_VONAGE = 'http://127.0.0.1:9';
/** Same for the bridge: a test never talks to a real bridge running on 127.0.0.1:8787. */
const NO_BRIDGE = 'http://127.0.0.1:9';

export interface LaunchedApp {
  app: ElectronApplication;
  page: Page;
}

export interface LaunchOptions {
  /**
   * `skip` (default): no app lock, as after "Set up later", so tests open on the filters.
   * `real`: whatever lock.json says; the app opens on the setup or lock screen.
   */
  lock?: 'skip' | 'real';
  /** Fake Vonage address (e2e/fake-vonage.ts). Real Vonage is never reachable from tests. */
  vonageUrl?: string;
  /** false: no Vonage keys, as on a computer without .env.local. */
  vonageKeys?: boolean;
  idleLockMs?: number;
}

/** Launches the built app with its own settings folder. */
export async function launchApp(
  userDataDir: string,
  options: LaunchOptions = {},
): Promise<LaunchedApp> {
  const lock = options.lock ?? 'skip';
  if (lock === 'skip') await skipLockSetup(userDataDir);
  await avoidRealBridge(userDataDir);
  const keys = options.vonageKeys ?? true;
  const app = await electron.launch({
    args: [MAIN_ENTRY],
    env: {
      ...process.env,
      NUTRIGUARD_USER_DATA_DIR: userDataDir,
      // Never the user's real .env.local, keys or ~/.nutriguard during tests.
      NUTRIGUARD_ENV_FILE: join(userDataDir, 'no-such.env'),
      NUTRIGUARD_DESKTOP_LOCK_PATH: bridgeLockPath(userDataDir),
      NUTRIGUARD_FAKE_VONAGE_URL: options.vonageUrl ?? NO_VONAGE,
      VONAGE_API_KEY: keys ? 'e2e-key' : '',
      VONAGE_API_SECRET: keys ? 'e2e-secret' : '',
      VONAGE_BRAND_NAME: 'NutriGuard',
      NUTRIGUARD_IDLE_LOCK_MS: options.idleLockMs ? String(options.idleLockMs) : '',
    },
  });
  const page = await app.firstWindow();
  await page
    .locator(lock === 'skip' ? '.nav-item' : '.lock-card')
    .first()
    .waitFor();
  return { app, page };
}

export function settingsPath(userDataDir: string): string {
  return join(userDataDir, 'settings.json');
}

export function lockPath(userDataDir: string): string {
  return join(userDataDir, 'lock.json');
}

/** What the local bridge reads to enforce strict mode (~/.nutriguard/desktop-lock.json). */
export function bridgeLockPath(userDataDir: string): string {
  return join(userDataDir, 'desktop-lock.json');
}

/**
 * The app syncs filters to its bridge in the background, even while locked. Without a
 * settings file it would use the default 127.0.0.1:8787, which may be your real bridge.
 */
async function avoidRealBridge(userDataDir: string): Promise<void> {
  try {
    await access(settingsPath(userDataDir));
  } catch {
    await seedSettings(userDataDir, { model: { bridgeUrl: NO_BRIDGE } });
  }
}

/** As if "Set up later" was chosen on the first launch. */
async function skipLockSetup(userDataDir: string): Promise<void> {
  try {
    await access(lockPath(userDataDir));
  } catch {
    await mkdir(userDataDir, { recursive: true });
    await writeFile(lockPath(userDataDir), JSON.stringify({ version: 1, setupDismissed: true }));
  }
}

/** Writes a settings file before launch, e.g. to point the app at a fake bridge. */
export async function seedSettings(userDataDir: string, settings: unknown): Promise<void> {
  await mkdir(userDataDir, { recursive: true });
  await writeFile(settingsPath(userDataDir), JSON.stringify(settings));
}

export async function readSettings(userDataDir: string): Promise<{
  diet: {
    preset: string;
    rules: Record<string, string>;
    allowlistedAuthors: string[];
    alwaysShowFollowing: boolean;
    customTopics: { term: string; action: string }[];
    strictModeLocked: boolean;
    maxGrade: string;
  };
  model: { bridgeUrl: string; modelId: string | null };
}> {
  return JSON.parse(await readFile(settingsPath(userDataDir), 'utf8'));
}
