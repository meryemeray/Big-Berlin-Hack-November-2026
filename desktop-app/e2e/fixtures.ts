import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';

const MAIN_ENTRY = resolve(import.meta.dirname, '../out/main/index.js');

export interface LaunchedApp {
  app: ElectronApplication;
  page: Page;
}

/** Launches the built app with its own settings folder. */
export async function launchApp(userDataDir: string): Promise<LaunchedApp> {
  const app = await electron.launch({
    args: [MAIN_ENTRY],
    env: { ...process.env, NUTRIGUARD_USER_DATA_DIR: userDataDir },
  });
  const page = await app.firstWindow();
  await page.locator('.nav-item').first().waitFor();
  return { app, page };
}

export function settingsPath(userDataDir: string): string {
  return join(userDataDir, 'settings.json');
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
    maxGrade: string;
  };
  model: { bridgeUrl: string; modelId: string | null };
}> {
  return JSON.parse(await readFile(settingsPath(userDataDir), 'utf8'));
}
