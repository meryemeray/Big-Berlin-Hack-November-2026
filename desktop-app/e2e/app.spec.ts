import { test as base, expect, type Page } from '@playwright/test';
import { type FakeBridge, startFakeBridge, startFakeSlmBridge } from './fake-bridge.ts';
import { launchApp, type LaunchedApp, readSettings, seedSettings } from './fixtures.ts';

interface Fixtures {
  userDataDir: string;
  bridge: FakeBridge;
  /** App pointed at a running fake bridge. */
  launched: LaunchedApp;
}

const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  userDataDir: async ({}, use, testInfo) => use(testInfo.outputPath('user-data')),
  // eslint-disable-next-line no-empty-pattern
  bridge: async ({}, use) => {
    const bridge = await startFakeBridge();
    await use(bridge);
    await bridge.close();
  },
  launched: async ({ userDataDir, bridge }, use) => {
    await seedSettings(userDataDir, { model: { bridgeUrl: bridge.url } });
    const launched = await launchApp(userDataDir);
    await use(launched);
    await launched.app.close();
  },
});

const ruleRow = (page: Page, title: string) =>
  page.locator('.row', { has: page.getByText(title, { exact: true }) });
const preset = (page: Page, title: string) => page.locator('.preset', { hasText: title });
const openModelPage = (page: Page) =>
  page.getByRole('button', { name: 'Local model', exact: true }).click();

test.describe('content filters', () => {
  test('offers Show, Blur and Remove only', async ({ launched: { page } }) => {
    const politics = ruleRow(page, 'Politics & outrage bait').getByRole('radio');
    await expect(politics).toHaveCount(3);
    await expect(
      ruleRow(page, 'Politics & outrage bait').getByRole('radio', { name: 'Warn' }),
    ).toHaveCount(0);
    await expect(
      ruleRow(page, 'Fake urgency & dark patterns').getByRole('radio', { name: 'Blur' }),
    ).toBeChecked();
    await expect(page.locator('.preset')).toHaveText([
      /Balanced/,
      /No politics/,
      /ED recovery/,
      /Light touch/,
      /Custom/,
    ]);
  });

  test('starts on Balanced with every category listed', async ({ launched: { page } }) => {
    await expect(page.locator('.topbar-title')).toHaveText('Content filters');
    await expect(preset(page, 'Balanced').locator('input')).toBeChecked();
    await expect(page.locator('[data-flag]')).toHaveCount(6);
    await expect(
      ruleRow(page, 'Politics & outrage bait').getByRole('radio', { name: 'Blur' }),
    ).toBeChecked();
    await expect(
      ruleRow(page, 'Scams & get-rich-quick').getByRole('radio', { name: 'Remove' }),
    ).toBeChecked();
  });

  test('a preset applies its rules and survives a restart', async ({ userDataDir, bridge }) => {
    await seedSettings(userDataDir, { model: { bridgeUrl: bridge.url } });
    let { app, page } = await launchApp(userDataDir);
    await preset(page, 'No politics').click();
    await expect(
      ruleRow(page, 'Politics & outrage bait').getByRole('radio', { name: 'Remove' }),
    ).toBeChecked();
    await expect(page.locator('.save-state')).toHaveText('Saved');
    await app.close();

    const saved = await readSettings(userDataDir);
    expect(saved.diet.preset).toBe('low_outrage');
    expect(saved.diet.rules.political_outrage_bait).toBe('skip');

    ({ app, page } = await launchApp(userDataDir));
    await expect(preset(page, 'No politics').locator('input')).toBeChecked();
    await app.close();
  });

  test('editing a category switches to Custom', async ({ launched: { page }, userDataDir }) => {
    await ruleRow(page, 'Politics & outrage bait').getByRole('radio', { name: 'Show' }).check();
    await expect(preset(page, 'Custom').locator('input')).toBeChecked();
    await expect(preset(page, 'Balanced').locator('input')).not.toBeChecked();
    await expect(page.locator('.save-state')).toHaveText('Saved');
    expect((await readSettings(userDataDir)).diet.rules.political_outrage_bait).toBe('allow');
  });

  test('sensitivity updates its hint', async ({ launched: { page } }) => {
    await page
      .getByRole('radiogroup', { name: 'Sensitivity' })
      .getByRole('radio', { name: 'Low' })
      .check();
    await expect(page.getByText('Only acts on severe cases.')).toBeVisible();
  });

  test('has no trusted accounts any more; "people I follow" is on and can be switched off', async ({
    launched: { page },
    userDataDir,
    bridge,
  }) => {
    await expect(page.getByText('Trusted accounts')).toHaveCount(0);
    const following = page
      .getByRole('radiogroup', { name: 'Always show posts from people I follow' })
      .getByRole('radio', { name: 'Off' });
    await following.check();
    await expect(page.locator('.save-state')).toHaveText('Saved');
    expect((await readSettings(userDataDir)).diet.alwaysShowFollowing).toBe(false);
    // The extension gets the filters through the local bridge.
    await expect
      .poll(() => (bridge.diet as { alwaysShowFollowing?: boolean } | null)?.alwaysShowFollowing)
      .toBe(false);
  });

  test('"Show posts graded A–C" is saved and reaches the bridge', async ({
    launched: { page },
    userDataDir,
    bridge,
  }) => {
    const grades = page.getByRole('radiogroup', { name: 'Show posts graded' });
    await expect(grades.getByRole('radio', { name: 'A–E' })).toBeChecked();
    await expect(page.getByText('Every grade is shown')).toBeVisible();

    await grades.getByRole('radio', { name: 'A–C' }).check();
    await expect(page.getByText('D and E are blurred.')).toBeVisible();
    await expect(page.locator('.save-state')).toHaveText('Saved');
    expect((await readSettings(userDataDir)).diet.maxGrade).toBe('C');
    await expect.poll(() => (bridge.diet as { maxGrade?: string } | null)?.maxGrade).toBe('C');
  });

  test('your topics are normalized, deduplicated, editable and reach the bridge', async ({
    launched: { page },
    userDataDir,
    bridge,
  }) => {
    const input = page.getByRole('textbox', { name: 'Topic to hide' });
    await input.fill('#Cat');
    await input.press('Enter');
    const row = page.locator('.topic-row');
    await expect(row.locator('.row-title')).toHaveText(['cat']);

    await input.fill('CAT');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'already on your list' })).toBeVisible();

    await row.getByRole('radio', { name: 'Remove' }).check();
    await expect(page.locator('.save-state')).toHaveText('Saved');
    expect((await readSettings(userDataDir)).diet.customTopics).toEqual([
      { term: 'cat', action: 'skip' },
    ]);
    await expect
      .poll(() => (bridge.diet as { customTopics?: unknown } | null)?.customTopics)
      .toEqual([{ term: 'cat', action: 'skip' }]);

    await page.getByRole('button', { name: 'Remove topic cat' }).click();
    await expect(page.getByText('No topics yet.')).toBeVisible();
  });

  test('sends the filters to the bridge when it starts, for the browser extension', async ({
    launched: { page },
    bridge,
  }) => {
    await expect(page.locator('.sidebar-status')).toContainText('Model connected');
    await expect.poll(() => bridge.diet).not.toBeNull();
    expect(bridge.diet).toMatchObject({ alwaysShowFollowing: true, customTopics: [] });
    expect(bridge.diet).not.toHaveProperty('strictModeLocked');
  });
});

test.describe('local model', () => {
  test('shows the bridge status and lists its models', async ({ launched: { page } }) => {
    await expect(page.locator('.sidebar-status')).toContainText('Model connected');
    await openModelPage(page);
    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    await expect(page.getByText('3 posts classified and remembered')).toBeVisible();
    const models = page.getByRole('radiogroup', { name: 'Active model' }).getByRole('radio');
    await expect(models).toHaveCount(3);
    await expect(models.first()).toBeChecked();
  });

  test('switching models updates the bridge and is remembered', async ({
    launched: { page },
    bridge,
    userDataDir,
  }) => {
    await openModelPage(page);
    await page.getByText('distil-lfm2-350m-v1').click();
    await expect(page.getByRole('radio', { name: /distil-lfm2-350m-v1/ })).toBeChecked();
    expect(bridge.activeModel).toBe('distil-lfm2-350m-v1');
    await expect
      .poll(async () => (await readSettings(userDataDir)).model.modelId)
      .toBe('distil-lfm2-350m-v1');
  });

  test('uses the latest fine-tuned model once installed and greys out older ones', async ({
    userDataDir,
    bridge,
  }) => {
    bridge.models.push('distil-lfm2-350m-v2', 'distil-lfm2-350m-v7');
    bridge.activeModel = 'distil-lfm2-350m-v2';
    await seedSettings(userDataDir, {
      model: { bridgeUrl: bridge.url, modelId: 'distil-lfm2-350m-v2' },
    });
    const { app, page } = await launchApp(userDataDir);
    await expect.poll(() => bridge.activeModel).toBe('distil-lfm2-350m-v7');

    await openModelPage(page);
    await expect(page.getByRole('radio', { name: /distil-lfm2-350m-v7/ })).toBeChecked();
    for (const older of ['distil-lfm2-350m-v1', 'distil-lfm2-350m-v2']) {
      const row = page.locator('.model-row', { hasText: older });
      await expect(row.getByRole('radio')).toBeDisabled();
      await expect(row).toContainText('Older version');
      // Older installed models can still be uninstalled to reclaim disk space.
      await expect(row.getByRole('button', { name: /Uninstall/ })).toBeEnabled();
    }
    const builtInRow = page.locator('.model-row', { hasText: 'heuristic-dev' });
    await expect(builtInRow.getByRole('radio')).toBeEnabled();
    await expect(builtInRow.getByRole('button', { name: /Uninstall/ })).toHaveCount(0);
    // Two-click confirmation before uninstalling a downloaded model.
    const latestRow = page.locator('.model-row', { hasText: 'distil-lfm2-350m-v7' });
    await latestRow.getByRole('button', { name: /Uninstall/ }).click();
    await expect(latestRow.getByRole('button', { name: /Confirm uninstall/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Download Fine-Tuned/ })).toBeHidden();
    await app.close();
  });

  test('offers the latest fine-tuned model while only an older one is installed', async ({
    userDataDir,
    bridge,
  }) => {
    bridge.activeModel = 'distil-lfm2-350m-v1';
    await seedSettings(userDataDir, {
      model: { bridgeUrl: bridge.url, modelId: 'distil-lfm2-350m-v1' },
    });
    const { app, page } = await launchApp(userDataDir);

    await openModelPage(page);
    const v1 = page.getByRole('radio', { name: /distil-lfm2-350m-v1/ });
    await expect(v1).toBeChecked();
    await expect(v1).toBeEnabled();
    await expect(page.getByRole('button', { name: /Download Fine-Tuned/ })).toBeVisible();
    await app.close();
  });

  test('re-applies the chosen model after the bridge restarts', async ({ userDataDir, bridge }) => {
    await seedSettings(userDataDir, {
      model: { bridgeUrl: bridge.url, modelId: 'base-lfm2-350m' },
    });
    const { app, page } = await launchApp(userDataDir);
    await expect(page.locator('.sidebar-status')).toContainText('LFM2 350M');
    expect(bridge.activeModel).toBe('base-lfm2-350m');
    await app.close();
  });

  test('clears the cache', async ({ launched: { page } }) => {
    await openModelPage(page);
    await page.getByRole('button', { name: 'Clear cache' }).click();
    await expect(page.getByText('0 posts classified and remembered')).toBeVisible();
  });

  test('tests a post with the current filters', async ({ launched: { page }, bridge }) => {
    await ruleRow(page, 'Politics & outrage bait').getByRole('radio', { name: 'Remove' }).check();
    await expect(page.locator('.save-state')).toHaveText('Saved');
    await openModelPage(page);
    await page.getByRole('button', { name: 'Political rage bait' }).click();

    const verdict = page.locator('.verdict');
    // The Nutri-Score label sits where the health bar was; no 0–100 number anymore.
    await expect(verdict.locator('.nutri-score')).toHaveAttribute('aria-label', 'Nutri-Score E');
    await expect(verdict.locator('.nutri-letter')).toHaveText(['A', 'B', 'C', 'D', 'E']);
    await expect(verdict.locator('.nutri-letter.is-active')).toHaveText('E');
    await expect(verdict).toContainText('Political Outrage Bait');
    await expect(verdict).toContainText('Removed from your feed');
    await expect(verdict).not.toContainText('/100');
    await expect(page.getByText('4 posts classified and remembered')).toBeVisible();

    const classify = bridge.requests.find((r) => r.path === '/classify');
    expect(classify?.body).toMatchObject({
      diet: { rules: { political_outrage_bait: 'skip' } },
    });
  });

  test('tests a post against your topics', async ({ launched: { page }, bridge }) => {
    await page.getByRole('textbox', { name: 'Topic to hide' }).fill('cat');
    await page.getByRole('textbox', { name: 'Topic to hide' }).press('Enter');
    await expect(page.locator('.save-state')).toHaveText('Saved');
    await openModelPage(page);
    await page.getByRole('textbox', { name: 'Post to test' }).fill('Sunday nap with my cats');
    await page.getByRole('button', { name: 'Check post' }).click();

    const verdict = page.locator('.verdict');
    await expect(verdict).toContainText('Your topic');
    await expect(verdict).toContainText('Matches your topic “cat”.');
    await expect(verdict).toContainText('Blurred until you reveal it');
    const classify = bridge.requests.find((r) => r.path === '/classify');
    expect(classify?.body).toMatchObject({
      diet: { customTopics: [{ term: 'cat', action: 'blur' }] },
    });
  });

  test('works with the fine-tuned model bridge', async ({ userDataDir }) => {
    const slm = await startFakeSlmBridge();
    await seedSettings(userDataDir, { model: { bridgeUrl: slm.url } });
    const { app, page } = await launchApp(userDataDir);

    await expect(page.locator('.sidebar-status')).toContainText('Qwen3.5 0.8B · vision');
    await ruleRow(page, 'Politics & outrage bait').getByRole('radio', { name: 'Remove' }).check();
    await expect(page.locator('.save-state')).toHaveText('Saved');
    await openModelPage(page);

    await expect(page.getByText('runs on Apple GPU (Metal)')).toBeVisible();
    await expect(page.getByText('Your bridge runs the fine-tuned model.')).toBeVisible();
    const models = page.getByRole('radiogroup', { name: 'Active model' }).getByRole('radio');
    await expect(models).toHaveCount(1);
    await expect(models.first()).toBeChecked();
    await expect(models.first()).toBeDisabled();
    await expect(page.locator('.cache-group')).toBeHidden();

    await page.getByRole('button', { name: 'Political rage bait' }).click();
    const verdict = page.locator('.verdict');
    await expect(verdict).toContainText('Outrage bait');
    await expect(verdict).toContainText('Removed from your feed');
    // This bridge only reports health (12/100): shown as the grade it maps to.
    await expect(verdict.locator('.nutri-letter.is-active')).toHaveText('E');
    await expect(verdict).not.toContainText('/100');
    const classify = slm.requests.find((r) => r.path === '/classify');
    expect(classify?.body).toMatchObject({ policy: { outrage_bait: 'skip' } });

    await app.close();
    await slm.close();
  });

  test('only accepts local bridge addresses', async ({
    launched: { page },
    userDataDir,
    bridge,
  }) => {
    await openModelPage(page);
    const address = page.getByRole('textbox', { name: 'Address' });
    await address.fill('http://example.com:8787');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'local address' })).toBeVisible();
    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    expect((await readSettings(userDataDir)).model.bridgeUrl).toBe(bridge.url);
  });

  test('shows how to start the bridge when it is offline', async ({ userDataDir }) => {
    const bridge = await startFakeBridge();
    const url = bridge.url;
    await bridge.close(); // nothing listens on this port any more
    await seedSettings(userDataDir, { model: { bridgeUrl: url } });

    const { app, page } = await launchApp(userDataDir);
    await expect(page.locator('.sidebar-status')).toContainText('Model offline');
    await openModelPage(page);
    await expect(page.getByText('Not reachable', { exact: true })).toBeVisible();
    await expect(page.locator('.hint-row')).toContainText('serve_local.py');
    await expect(page.getByRole('button', { name: 'Check post' })).toBeDisabled();
    await app.close();
  });
});

test.describe('help', () => {
  test('explains the actions and links to the right pages', async ({ launched: { page } }) => {
    await page.getByRole('button', { name: 'Help', exact: true }).click();
    await expect(page.locator('.topbar-title')).toHaveText('Help');
    const cards = page.locator('.action-card');
    await expect(cards).toHaveCount(3);
    await expect(page.locator('.action-card[data-action="warn"]')).toHaveCount(0);
    await expect(page.locator('.action-card[data-action="blur"]')).toContainText(
      'covered by frosted glass',
    );
    await expect(page.getByText('What everything means')).toBeVisible();

    await page.getByRole('button', { name: 'Open Try your filters' }).click();
    await expect(page.locator('.topbar-title')).toHaveText('Local model');
    await expect(page.locator('#try-filters')).toBeInViewport();
  });

  test('"What do these mean?" jumps to the actions', async ({ launched: { page } }) => {
    await page.getByRole('button', { name: 'What do these mean?' }).click();
    await expect(page.locator('.topbar-title')).toHaveText('Help');
    await expect(page.locator('#help-actions')).toBeInViewport();
  });

  test('opens from the Help menu', async ({ launched: { app, page } }) => {
    await app.evaluate(({ Menu }) =>
      Menu.getApplicationMenu()?.getMenuItemById('open-help')?.click(),
    );
    await expect(page.locator('.topbar-title')).toHaveText('Help');
  });

  test('troubleshooting answers expand', async ({ launched: { page } }) => {
    await page.getByRole('button', { name: 'Help', exact: true }).click();
    await page.getByText('Local model says “Not reachable”').click();
    await expect(page.locator('.faq details[open]')).toContainText('serve_local.py');
  });
});

test.describe('security', () => {
  test('the renderer is sandboxed behind a narrow API and a strict CSP', async ({
    launched: { page },
  }) => {
    const probe = await page.evaluate(() => ({
      require: typeof (window as unknown as { require?: unknown }).require,
      process: typeof (window as unknown as { process?: unknown }).process,
      api: Object.keys((window as unknown as { nutriguard: object }).nutriguard).sort(),
      popup: window.open('https://example.com') === null,
      csp: document
        .querySelector('meta[http-equiv="Content-Security-Policy"]')
        ?.getAttribute('content'),
    }));
    expect(probe.require).toBe('undefined');
    expect(probe.process).toBe('undefined');
    expect(probe.api).toEqual(['lock', 'model', 'onShowHelp', 'platform', 'settings']);
    expect(probe.popup).toBe(true);
    expect(probe.csp).toContain("default-src 'none'");
    expect(probe.csp).toContain("script-src 'self'");
  });

  test('navigation away from the app is blocked', async ({ launched: { page } }) => {
    const before = page.url();
    await page.evaluate(() => {
      window.location.href = 'https://example.com';
    });
    await page.waitForTimeout(300);
    expect(page.url()).toBe(before);
  });
});
