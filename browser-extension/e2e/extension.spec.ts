import type { Locator, Page, TestInfo } from '@playwright/test';
import { MOCK_VERDICT } from '../src/core/classifier';
import { expect, test } from './fixtures';
import { instagramPost } from './mock-feeds';

const overlay = (post: Locator) => post.locator('[data-nutriguard-ui="overlay"]');

// Resolved values of tokens from src/styles/tokens.css.
const TOKEN_BG = 'rgb(15, 23, 42)';
const TOKEN_TEXT = 'rgb(248, 250, 252)';
const TOKEN_FAIR = 'rgb(245, 158, 11)';

/** Every blocked post and reel, on every platform, shows the same card. */
async function expectBlocked(post: Locator, kind: 'post' | 'reel') {
  await expect(post).toHaveAttribute('data-nutriguard', 'blocked');
  const card = overlay(post);
  await expect(card.locator('.title')).toHaveText('Content blocked');
  await expect(card.locator('[role="meter"]')).toHaveAttribute(
    'aria-valuenow',
    String(MOCK_VERDICT.healthScore),
  );
  await expect(card.locator('.health-value')).toHaveText(
    `${MOCK_VERDICT.healthScore}/100 · Questionable`,
  );
  await expect(card.locator('.flag')).toHaveText(['Urgency dark pattern']);
  await expect(card.locator('.reason')).toHaveText(MOCK_VERDICT.reason);
  await expect(card.locator('.reveal')).toHaveText(`Show ${kind} anyway`);
  // Shared tokens resolve inside the shadow root; the card itself stays sharp.
  await expect(card.locator('.title')).toHaveCSS('color', TOKEN_TEXT);
  await expect(card.locator('.health-value')).toHaveCSS('color', TOKEN_FAIR);
  await expect(card).toHaveCSS('filter', 'none');
  // The post content underneath is blurred.
  await expect(post.locator('[data-nutriguard-blur]').first()).toHaveCSS('filter', /blur/);
}

async function expectNotBlocked(post: Locator) {
  await expect(post).not.toHaveAttribute('data-nutriguard', /.*/);
  await expect(overlay(post)).toHaveCount(0);
}

/** Asserts exactly the items at the given 0-based indexes are blocked. */
async function expectBlockedIndexes(items: Locator, blocked: number[], kind: 'post' | 'reel') {
  const count = await items.count();
  for (let i = 0; i < count; i++) {
    if (blocked.includes(i)) await expectBlocked(items.nth(i), kind);
    else await expectNotBlocked(items.nth(i));
  }
}

async function screenshot(page: Page, testInfo: TestInfo, name: string, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await testInfo.attach(name, {
    body: await page.screenshot({ path: testInfo.outputPath(`${name}.png`) }),
    contentType: 'image/png',
  });
}

const igPosts = (page: Page) => page.locator('article:has(img)');

test.describe('Instagram feed', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('https://www.instagram.com/');
    await expect(igPosts(page).nth(2)).toHaveAttribute('data-nutriguard', 'blocked');
  });

  test('blocks every third post and has no block button', async ({ page }, testInfo) => {
    await expectBlockedIndexes(igPosts(page), [2, 5], 'post');
    await expect(igPosts(page).nth(2)).toHaveAttribute('data-nutriguard-seq', '3');
    // The empty placeholder <article> is not counted.
    await expect(page.locator('article:not(:has(img))')).not.toHaveAttribute(
      'data-nutriguard-seq',
      /.*/,
    );
    await expect(page.locator('[data-nutriguard-ui="fab"]')).toHaveCount(0);
    await screenshot(page, testInfo, 'instagram-feed', igPosts(page).nth(2));
  });

  test('keeps counting as the feed loads more posts', async ({ page }) => {
    await page.evaluate(
      (html) => document.querySelector('main')?.insertAdjacentHTML('beforeend', html),
      instagramPost(8) + instagramPost(9),
    );
    await expectBlocked(igPosts(page).nth(8), 'post');
    await expectNotBlocked(igPosts(page).nth(7));
  });

  test('re-blocks a blocked post the site re-mounts, without recounting it', async ({ page }) => {
    await page.evaluate((html) => {
      const third = document.querySelectorAll('article:has(img)')[2];
      third?.insertAdjacentHTML('afterend', html);
      third?.remove();
    }, instagramPost(3));
    const remounted = igPosts(page).nth(2);
    await expectBlocked(remounted, 'post');
    await expect(remounted).toHaveAttribute('data-nutriguard-seq', '3');
    await expectNotBlocked(igPosts(page).nth(3));
  });

  test('"Show anyway" reveals the post, and it stays revealed', async ({ page }) => {
    const post = igPosts(page).nth(2);
    await overlay(post).locator('.reveal').click();
    await expectNotBlocked(post);
    await expect(post.locator('img')).toHaveCSS('filter', 'none');

    await page.evaluate((html) => {
      const third = document.querySelectorAll('article:has(img)')[2];
      third?.insertAdjacentHTML('afterend', html);
      third?.remove();
    }, instagramPost(3));
    await expect(igPosts(page).nth(2)).toHaveAttribute('data-nutriguard-seq', '3');
    await expectNotBlocked(igPosts(page).nth(2));
  });
});

test('Instagram reels: blocks every third reel', async ({ page }, testInfo) => {
  await page.goto('https://www.instagram.com/reels/abc123/');
  const reels = page.locator('.reel-slot');
  await expect(reels.nth(2)).toHaveAttribute('data-nutriguard', 'blocked');
  await expectBlockedIndexes(reels, [2, 5], 'reel');
  await screenshot(page, testInfo, 'instagram-reel', reels.nth(2));
});

test.describe('LinkedIn', () => {
  test('blocks every third post card and blurs through display:contents', async ({
    page,
  }, testInfo) => {
    await page.goto('https://www.linkedin.com/feed/');
    const cards = page.locator('[componentkey^="update-card-focus"]:not(#lazy-card)');
    await expect(cards.nth(2)).toHaveAttribute('data-nutriguard', 'blocked');
    await expectBlockedIndexes(cards, [2, 5], 'post');

    // The blur lands on the rendered body, not the display:contents wrapper.
    const blocked = cards.nth(2);
    await expect(blocked.locator('[data-display-contents]')).not.toHaveAttribute(
      'data-nutriguard-blur',
      /.*/,
    );
    await expect(blocked.locator('.card-body')).toHaveCSS('filter', /blur/);

    // "Start a post" and the 2px lazy slot are not counted.
    await expect(page.locator('[role="listitem"]:not([componentkey])')).not.toHaveAttribute(
      'data-nutriguard-seq',
      /.*/,
    );
    await expect(page.locator('#lazy-card')).not.toHaveAttribute('data-nutriguard-seq', /.*/);

    await screenshot(page, testInfo, 'linkedin-feed', blocked);
  });

  test('counts a lazy card once it grows, on inner-container scroll', async ({ page }) => {
    await page.goto('https://www.linkedin.com/feed/');
    await expect(page.locator('[data-nutriguard-seq]')).toHaveCount(6);

    // Growing via style is not a childList mutation; the inner scroll triggers the rescan.
    await page.evaluate(() => {
      const lazy = document.getElementById('lazy-card');
      if (lazy) lazy.style.height = '300px';
      document.getElementById('workspace')?.scrollBy(0, 50);
    });
    await expect(page.locator('#lazy-card')).toHaveAttribute('data-nutriguard-seq', '7');
  });

  test('legacy URN markup: blocks the third post and ignores nested URNs', async ({ page }) => {
    await page.goto('https://www.linkedin.com/legacy-feed/');
    const posts = page.locator('main > [data-urn]');
    await expect(posts.nth(2)).toHaveAttribute('data-nutriguard', 'blocked');
    await expectBlockedIndexes(posts, [2], 'post');
    await expect(page.locator('[data-urn*="comment-"][data-nutriguard-seq]')).toHaveCount(0);
  });
});

test('popup shows what was blocked in the active tab', async ({ context, extensionId }) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  // The popup is its own active tab here, so it sees no supported site.
  await expect(popup.locator('#status')).toContainText('Open Instagram or LinkedIn');
  await expect(popup.locator('#stats')).toBeHidden();
  await expect(popup.locator('body')).toHaveCSS('background-color', TOKEN_BG);
  await expect(popup.locator('button')).toHaveCount(0);

  const feed = await context.newPage();
  await feed.goto('https://www.instagram.com/');
  await expect(igPosts(feed).nth(5)).toHaveAttribute('data-nutriguard', 'blocked');

  // Reload the popup while the feed tab is active so it targets that tab.
  await feed.bringToFront();
  await popup.reload();
  await expect(popup.locator('#status')).toHaveText('Active on Instagram');
  await expect(popup.locator('#blocked-count')).toHaveText('2');
  await expect(popup.locator('#seen-count')).toHaveText('7');
  await expect(popup.locator('#mode')).toHaveText('Demo mode: every 3rd post and reel is blocked.');
});
