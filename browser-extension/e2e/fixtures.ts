import { type BrowserContext, chromium, test as base } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { routeMockFeeds } from './mock-feeds';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXTENSION_PATH = path.join(ROOT, 'dist/chrome-mv3');

/** Launches Playwright's Chromium with the built extension loaded. '' = throwaway profile. */
export function launchWithExtension(
  userDataDir: string,
  options: { headless?: boolean } = {},
): Promise<BrowserContext> {
  return chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium', // full Chromium; its headless mode supports extensions
    headless: options.headless ?? true,
    viewport: { width: 1280, height: 900 },
    args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
  });
}

interface Fixtures {
  context: BrowserContext;
  extensionId: string;
}

/** Each test gets a fresh Chromium profile with the extension loaded and mock feeds routed. */
export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    const context = await launchWithExtension('');
    await routeMockFeeds(context);
    // Isolate mock-feed E2E tests from any live local bridge running on the developer's machine
    // so deterministic demo-mode assertions don't flake when serve_local.py is up.
    await context.route('http://127.0.0.1:8787/**', (route) => route.abort('connectionrefused'));
    await context.route('http://127.0.0.1:8788/**', (route) => route.abort('connectionrefused'));
    await use(context);
    await context.close();
  },

  extensionId: async ({ context }, use) => {
    // No background worker to read the id from, so take it from chrome://extensions.
    const page = await context.newPage();
    await page.goto('chrome://extensions');
    const id = await page.locator('extensions-item').first().getAttribute('id');
    await page.close();
    if (!id) throw new Error('Extension did not load');
    await use(id);
  },
});

export const expect = test.expect;

export const LIVE_PROFILE_DIR = path.join(ROOT, '.auth/live-profile');
