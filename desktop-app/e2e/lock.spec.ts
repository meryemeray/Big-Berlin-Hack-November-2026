import { readFile } from 'node:fs/promises';
import { test as base, expect, type Page } from '@playwright/test';
import type { NutriGuardApi } from '../src/core/api.ts';
import { type FakeBridge, startFakeBridge } from './fake-bridge.ts';
import { type FakeVonage, startFakeVonage } from './fake-vonage.ts';
import {
  bridgeLockPath,
  launchApp,
  type LaunchOptions,
  lockPath,
  readSettings,
  seedSettings,
} from './fixtures.ts';

/** The preload API, as page.evaluate sees it. */
type AppWindow = { nutriguard: NutriGuardApi };

const PASSWORD = 'correct horse battery';
/** A UK number reserved for fiction (Ofcom 07700 900xxx); only the fake Vonage sees it. */
const PHONE = '+44 7700 900123';
const PHONE_DIGITS = '447700900123';

interface Fixtures {
  userDataDir: string;
  vonage: FakeVonage;
  bridge: FakeBridge;
}

const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  userDataDir: async ({}, use, testInfo) => use(testInfo.outputPath('user-data')),
  // eslint-disable-next-line no-empty-pattern
  vonage: async ({}, use) => {
    const vonage = await startFakeVonage();
    await use(vonage);
    await vonage.close();
  },
  // eslint-disable-next-line no-empty-pattern
  bridge: async ({}, use) => {
    const bridge = await startFakeBridge();
    await use(bridge);
    await bridge.close();
  },
});

const launchLocked = (userDataDir: string, options: LaunchOptions = {}) =>
  launchApp(userDataDir, { lock: 'real', ...options });

const heading = (page: Page) => page.locator('.lock-title');
const ruleRow = (page: Page, title: string) =>
  page.locator('.row', { has: page.getByText(title, { exact: true }) });

/** Filters, model and settings can't be read while locked: the main process refuses. */
async function expectSettingsBlocked(page: Page): Promise<void> {
  await expect(page.locator('.nav-item')).toHaveCount(0);
  const error = await page.evaluate(() =>
    (window as unknown as AppWindow).nutriguard.settings.get().then(
      () => null,
      (reason: unknown) => String(reason),
    ),
  );
  expect(error).toContain('NutriGuard is locked');
}

/** Runs the first-launch setup and returns the backup codes it showed. */
async function setUpLock(page: Page, vonage: FakeVonage): Promise<string[]> {
  await expect(heading(page)).toHaveText('Lock NutriGuard');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repeat password').fill(PASSWORD);
  await page.getByLabel('Mobile number').fill(PHONE);
  await page.getByRole('button', { name: 'Text me a code' }).click();
  await expect(heading(page)).toHaveText('Check your phone');
  await page.getByLabel('Code from the text message').fill(vonage.code);
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(heading(page)).toHaveText('Save your backup codes');
  const codes = await page.locator('.backup-code').allTextContents();
  await page.getByRole('button', { name: 'I saved my codes' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('Content filters');
  return codes;
}

async function enterPassword(page: Page, password = PASSWORD): Promise<void> {
  await expect(heading(page)).toHaveText('NutriGuard is running');
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Continue' }).click();
}

/** Sets up a lock in a first launch, then quits. */
async function withLock(userDataDir: string, vonage: FakeVonage): Promise<string[]> {
  const { app, page } = await launchLocked(userDataDir, { vonageUrl: vonage.url });
  const codes = await setUpLock(page, vonage);
  await app.close();
  return codes;
}

test.describe('app lock', () => {
  test('first launch: password, phone confirmed by SMS, backup codes shown once', async ({
    userDataDir,
    vonage,
  }) => {
    const { app, page } = await launchLocked(userDataDir, { vonageUrl: vonage.url });
    await expectSettingsBlocked(page);

    await page.getByLabel('Password', { exact: true }).fill('short');
    await page.getByRole('button', { name: 'Text me a code' }).click();
    await expect(page.getByRole('alert')).toHaveText('Use at least 8 characters.');

    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Repeat password').fill(`${PASSWORD}!`);
    await page.getByRole('button', { name: 'Text me a code' }).click();
    await expect(page.getByRole('alert')).toHaveText('The passwords don’t match.');

    await page.getByLabel('Repeat password').fill(PASSWORD);
    await page.getByLabel('Mobile number').fill('0170 123');
    await page.getByRole('button', { name: 'Text me a code' }).click();
    await expect(page.getByRole('alert')).toContainText('country code');

    await page.getByLabel('Mobile number').fill(PHONE);
    await page.getByRole('button', { name: 'Text me a code' }).click();
    await expect(heading(page)).toHaveText('Check your phone');
    await expect(page.locator('.lock-lead')).toHaveText(
      'Enter the code we texted to +44 ••• ••23.',
    );
    // Vonage Verify v2: one SMS workflow to the E.164 digits, brand from .env.local.
    expect(vonage.sentTo).toEqual([PHONE_DIGITS]);
    expect(vonage.requests[0]?.body).toEqual({
      brand: 'NutriGuard',
      workflow: [{ channel: 'sms', to: PHONE_DIGITS }],
    });

    await page.getByLabel('Code from the text message').fill('111111');
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByRole('alert')).toHaveText('That code isn’t right.');
    await expectSettingsBlocked(page);

    await page.getByLabel('Code from the text message').fill(vonage.code);
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(heading(page)).toHaveText('Save your backup codes');
    const codes = await page.locator('.backup-code').allTextContents();
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    for (const code of codes) expect(code).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}$/);

    await page.getByRole('button', { name: 'I saved my codes' }).click();
    await expect(page.locator('.topbar-title')).toHaveText('Content filters');
    await expect(page.getByRole('button', { name: 'Lock NutriGuard' })).toBeVisible();
    await app.close();

    // Only hashes on disk: never the password or a backup code.
    const lockFile = await readFile(lockPath(userDataDir), 'utf8');
    expect(lockFile).not.toContain(PASSWORD);
    for (const code of codes) expect(lockFile).not.toContain(code.replace('-', ''));
    const saved = JSON.parse(lockFile);
    expect(saved.credentials.password).toMatchObject({ algo: 'scrypt', N: 32768, r: 8, p: 1 });
    expect(saved.credentials.phone).toBe(`+${PHONE_DIGITS}`);
    expect(saved.credentials.backupCodes.hashes).toHaveLength(8);
    // The bridge's copy: strict mode off, plus the key for signed filter changes.
    const bridgeLock = JSON.parse(await readFile(bridgeLockPath(userDataDir), 'utf8'));
    expect(bridgeLock).toMatchObject({ version: 1, strictMode: false });
    expect(bridgeLock.key).toMatch(/^[0-9a-f]{64}$/);
  });

  test('every launch asks for the password, then a texted code', async ({
    userDataDir,
    vonage,
  }) => {
    await withLock(userDataDir, vonage);
    const { app, page } = await launchLocked(userDataDir, { vonageUrl: vonage.url });
    await expectSettingsBlocked(page);
    // No local model in this test: the lock screen says filtering has stopped.
    await expect(page.locator('.run-status')).toHaveText('Local model offline');
    await expect(page.locator('.lock-text')).toContainText('Start the local model');

    await enterPassword(page, 'not my password');
    await expect(page.getByRole('alert')).toHaveText('Wrong password.');
    await expect(heading(page)).toHaveText('NutriGuard is running');

    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(heading(page)).toHaveText('Second step');
    // The code is texted right after the password.
    await expect.poll(() => vonage.sentTo.length).toBe(2);
    await expectSettingsBlocked(page);

    await page.getByLabel('Code from the text message').fill('999999');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.getByRole('alert')).toHaveText('That code isn’t right.');
    await expectSettingsBlocked(page);

    await page.getByLabel('Code from the text message').fill(vonage.code);
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.locator('.topbar-title')).toHaveText('Content filters');
    const settings = await page.evaluate(() =>
      (window as unknown as AppWindow).nutriguard.settings.get(),
    );
    expect(settings.diet.preset).toBe('balanced');
    await app.close();
  });

  test('a backup code unlocks without internet, and only once', async ({ userDataDir, vonage }) => {
    const codes = await withLock(userDataDir, vonage);
    const [first = '', second = ''] = codes;
    // No vonageUrl: Vonage can't be reached, like the demo with Wi-Fi off.
    const { app, page } = await launchLocked(userDataDir);
    await enterPassword(page);
    await expect(heading(page)).toHaveText('Second step');
    await expect(page.locator('.lock-notice')).toContainText('Couldn’t reach Vonage');

    await page.getByRole('button', { name: 'Use a backup code instead' }).click();
    await page.getByLabel('Backup code').fill(first);
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.locator('.topbar-title')).toHaveText('Content filters');

    // Lock again from the sidebar: the same code doesn't work twice.
    await page.getByRole('button', { name: 'Lock NutriGuard' }).click();
    await enterPassword(page);
    await page.getByRole('button', { name: 'Use a backup code instead' }).click();
    await page.getByLabel('Backup code').fill(first);
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'That backup code isn’t right or was already used.',
    );

    // Codes are forgiving about case and the dash.
    await page.getByLabel('Backup code').fill(second.replace('-', ' ').toUpperCase());
    await page.getByRole('button', { name: 'Unlock' }).click();
    await page.getByRole('button', { name: 'App lock' }).click();
    await expect(page.getByText('6 of 8 left')).toBeVisible();
    await app.close();
  });

  test('locks itself after being idle', async ({ userDataDir, vonage }) => {
    await withLock(userDataDir, vonage);
    const { app, page } = await launchLocked(userDataDir, {
      vonageUrl: vonage.url,
      idleLockMs: 2500,
    });
    await enterPassword(page);
    await page.getByLabel('Code from the text message').fill(vonage.code);
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.locator('.topbar-title')).toHaveText('Content filters');

    // No input for a while: back to the lock screen, filters gone from the window.
    await expect(heading(page)).toHaveText('NutriGuard is running', { timeout: 8000 });
    await expectSettingsBlocked(page);
    await app.close();
  });

  test('too many wrong passwords mean a wait, also after a restart', async ({
    userDataDir,
    vonage,
  }) => {
    await withLock(userDataDir, vonage);
    let { app, page } = await launchLocked(userDataDir, { vonageUrl: vonage.url });
    for (let i = 1; i <= 4; i += 1) {
      await enterPassword(page, `wrong ${i}`);
      await expect(page.getByRole('alert')).toContainText('Wrong password.');
    }
    await enterPassword(page, 'wrong 5');
    await expect(page.getByRole('alert')).toContainText('Too many wrong tries: wait 30 s.');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await app.close();

    ({ app, page } = await launchLocked(userDataDir, { vonageUrl: vonage.url }));
    await expect(page.getByRole('alert')).toContainText('Too many wrong tries');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await app.close();
  });

  test('without Vonage keys, setup says what to add and can be skipped', async ({
    userDataDir,
  }) => {
    const { app, page } = await launchLocked(userDataDir, { vonageKeys: false });
    await expect(page.locator('.lock-warning')).toContainText('VONAGE_API_KEY');
    await expect(page.getByRole('button', { name: 'Text me a code' })).toBeDisabled();
    await page.getByRole('button', { name: 'Set up later' }).click();
    await expect(page.locator('.topbar-title')).toHaveText('Content filters');
    await page.getByRole('button', { name: 'App lock' }).click();
    await expect(page.getByRole('button', { name: 'Set up app lock' })).toBeVisible();
    await app.close();

    // Skipping is remembered (by the app, the fixture leaves an existing lock.json alone):
    // the next launch opens straight on the filters.
    expect(JSON.parse(await readFile(lockPath(userDataDir), 'utf8'))).toMatchObject({
      setupDismissed: true,
      credentials: null,
    });
    const next = await launchApp(userDataDir, { vonageKeys: false });
    await expect(next.page.locator('.lock-card')).toHaveCount(0);
    await next.app.close();
  });

  test('logged out: filters and model stay applied, and the bridge knows it is locked', async ({
    userDataDir,
    vonage,
    bridge,
  }) => {
    await seedSettings(userDataDir, {
      model: { bridgeUrl: bridge.url, modelId: 'base-lfm2-350m' },
    });
    await withLock(userDataDir, vonage);
    // As after a bridge restart: no filters pushed yet and the default model.
    bridge.diet = null;
    bridge.activeModel = 'heuristic-dev';

    const { app, page } = await launchLocked(userDataDir, { vonageUrl: vonage.url });
    await expect(heading(page)).toHaveText('NutriGuard is running');
    await expect(page.locator('.run-status')).toHaveText('Filters on · local model running');
    await expect(page.locator('.lock-text')).toContainText('Your feeds stay filtered');
    // Without unlocking, the app puts your filters and model back on the bridge.
    await expect.poll(() => bridge.activeModel).toBe('base-lfm2-350m');
    await expect.poll(() => bridge.diet).not.toBeNull();
    const push = bridge.requests.filter((r) => r.method === 'PUT' && r.path === '/admin/diet');
    expect(push.at(-1)?.unlockToken).toBeTruthy(); // signed: the bridge takes it while locked
    const readLease = async () =>
      JSON.parse(await readFile(bridgeLockPath(userDataDir), 'utf8')).unlockedUntil as number;
    expect(await readLease()).toBe(0); // the bridge hides your filters while this is 0
    await expectSettingsBlocked(page);

    await enterPassword(page);
    await page.getByLabel('Code from the text message').fill(vonage.code);
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.locator('.topbar-title')).toHaveText('Content filters');
    await expect.poll(readLease).toBeGreaterThan(Date.now() / 1000);

    await page.getByRole('button', { name: 'Lock NutriGuard' }).click();
    await expect(heading(page)).toHaveText('NutriGuard is running');
    await expect.poll(readLease).toBe(0);
    await app.close();
  });

  test('strict mode: loosening needs a fresh code; the bridge gets signed filters', async ({
    userDataDir,
    vonage,
    bridge,
  }) => {
    await seedSettings(userDataDir, { model: { bridgeUrl: bridge.url } });
    const { app, page } = await launchLocked(userDataDir, { vonageUrl: vonage.url });
    await setUpLock(page, vonage);

    await page.getByRole('button', { name: 'App lock' }).click();
    await page
      .getByRole('radiogroup', { name: 'Strict mode' })
      .getByRole('radio', { name: 'On' })
      .check();
    await expect
      .poll(async () => (await readSettings(userDataDir)).diet.strictModeLocked)
      .toBe(true);
    const bridgeLock = JSON.parse(await readFile(bridgeLockPath(userDataDir), 'utf8'));
    expect(bridgeLock.strictMode).toBe(true);

    await page.getByRole('button', { name: 'Content filters' }).click();
    await expect(page.locator('.strict-note')).toBeVisible();
    const politics = ruleRow(page, 'Politics & outrage bait');

    // Stricter is always fine.
    await politics.getByRole('radio', { name: 'Remove' }).check();
    await expect(page.locator('.save-state')).toHaveText('Saved');
    await expect(page.locator('.step-up')).toBeHidden();

    // Looser asks for a fresh code; Cancel puts it back.
    await politics.getByRole('radio', { name: 'Show' }).click();
    const dialog = page.locator('.step-up');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await expect(politics.getByRole('radio', { name: 'Remove' })).toBeChecked();
    expect((await readSettings(userDataDir)).diet.rules.political_outrage_bait).toBe('skip');

    // The main process enforces it too, not just the dialog.
    const refused = await page.evaluate(async () => {
      const current = await (window as unknown as AppWindow).nutriguard.settings.get();
      const diet = {
        ...current.diet,
        rules: { ...current.diet.rules, scam_fomo: 'allow' as const },
      };
      return (window as unknown as AppWindow).nutriguard.settings.update({ diet }).then(
        () => null,
        (reason: unknown) => String(reason),
      );
    });
    expect(refused).toContain('Strict mode is on');

    // With a fresh code it goes through.
    await politics.getByRole('radio', { name: 'Show' }).click();
    await dialog.getByRole('button', { name: 'Text me a code' }).click();
    await dialog.getByLabel('Code from the text message').fill(vonage.code);
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await expect(dialog).toBeHidden();
    await expect(politics.getByRole('radio', { name: 'Show' })).toBeChecked();
    await expect
      .poll(async () => (await readSettings(userDataDir)).diet.rules.political_outrage_bait)
      .toBe('allow');

    // Every filter push to the bridge carries a short-lived token it can check.
    await expect
      .poll(
        () =>
          (bridge.diet as { rules?: Record<string, string> } | null)?.rules?.political_outrage_bait,
      )
      .toBe('allow');
    const pushes = bridge.requests.filter((r) => r.method === 'PUT' && r.path === '/admin/diet');
    const token = pushes.at(-1)?.unlockToken ?? '';
    const [payload = ''] = token.split('.');
    expect(JSON.parse(Buffer.from(payload, 'base64url').toString())).toMatchObject({
      scope: 'bridge_diet',
    });
    await app.close();
  });
});
