import type { BrowserContext, Locator, Page, TestInfo } from '@playwright/test';
import { MOCK_VERDICT } from '../src/core/classifier';
import { expect, test } from './fixtures';
import { instagramPost } from './mock-feeds';

const overlay = (post: Locator) => post.locator('[data-nutriguard-ui="overlay"]');

type Theme = 'light' | 'dark';

// Resolved values of tokens from src/styles/tokens.css.
const TOKENS: Record<Theme, { text: string }> = {
  light: { text: 'rgb(29, 29, 31)' },
  dark: { text: 'rgb(245, 245, 247)' },
};
/** Official Nutri-Score colour of grade C (the demo verdict's grade). */
const NUTRI_C = 'rgb(254, 203, 2)';
const POPUP_BG_LIGHT = 'rgb(245, 245, 247)';

/** Every blocked post and reel, on every platform, shows the same card, themed to the page. */
async function expectBlocked(post: Locator, kind: 'post' | 'reel', theme: Theme = 'light') {
  await expect(post).toHaveAttribute('data-nutriguard', 'blocked');
  const card = overlay(post);
  await expect(card).toHaveAttribute('data-theme', theme);
  await expect(card.locator('.title')).toHaveText('Content blocked');
  // A Nutri-Score label (A–E, this post's grade highlighted) instead of a 0–100 number.
  const score = card.locator('.nutri-score');
  await expect(score).toHaveAttribute('aria-label', `Nutri-Score ${MOCK_VERDICT.grade}`);
  await expect(score.locator('.nutri-letter')).toHaveText(['A', 'B', 'C', 'D', 'E']);
  await expect(score.locator('.nutri-letter.is-active')).toHaveText(MOCK_VERDICT.grade ?? '');
  await expect(card.getByText(/\/100/)).toHaveCount(0);
  await expect(card.locator('.flag')).toHaveText(['Urgency dark pattern']);
  await expect(card.locator('.reason')).toHaveText(MOCK_VERDICT.reason);
  await expect(card.locator('.reveal')).toHaveText(`Show ${kind} anyway`);
  // Shared tokens resolve inside the shadow root; the card itself stays sharp.
  await expect(card.locator('.title')).toHaveCSS('color', TOKENS[theme].text);
  await expect(score.locator('.nutri-letter.is-active')).toHaveCSS('background-color', NUTRI_C);
  await expect(card).toHaveCSS('filter', 'none');
  // No card window: text sits on the surface. The surface catches clicks over the blocked
  // area, and everything blurred underneath is inert (no clicks, no keyboard focus).
  await expect(card.locator('.card')).toHaveCount(0);
  await expect(card).toHaveCSS('pointer-events', 'none');
  await expect(card.locator('.veil')).toHaveCSS('pointer-events', 'auto');
  await expect(card.locator('.content')).toHaveCSS('pointer-events', 'none');
  await expect(card.locator('.reveal')).toHaveCSS('pointer-events', 'auto');
  await expect(post.locator('[data-nutriguard-blur]').first()).toHaveAttribute('inert', '');
  // The post structure underneath is softened to outlines.
  await expect(post.locator('[data-nutriguard-blur]').first()).toHaveCSS('filter', /blur\(6px\)/);

  if (kind === 'reel') {
    // Reels: a rounded frosted pane; the blurred video is rounded to match.
    await expect(card).toHaveAttribute('data-layout', 'reel');
    await expect(card).toHaveCSS('border-radius', '18px');
    await expect(post.locator('[data-nutriguard-media]').first()).toHaveCSS(
      'clip-path',
      'inset(0px round 18px)',
    );
  } else {
    // Feed posts collapse to a short strip.
    await expect(card).toHaveAttribute('data-layout', 'strip');
    await expect(post).toHaveAttribute('data-nutriguard-compact', '');
    await expect.poll(async () => (await post.boundingBox())?.height).toBeLessThanOrEqual(234); // 230 + borders
  }
}

async function expectNotBlocked(post: Locator) {
  await expect(post).not.toHaveAttribute('data-nutriguard', /.*/);
  await expect(overlay(post)).toHaveCount(0);
}

/** Asserts exactly the items at the given 0-based indexes are blocked. */
async function expectBlockedIndexes(
  items: Locator,
  blocked: number[],
  kind: 'post' | 'reel',
  theme: Theme = 'light',
) {
  const count = await items.count();
  for (let i = 0; i < count; i++) {
    if (blocked.includes(i)) await expectBlocked(items.nth(i), kind, theme);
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

  test('links behind the blur cannot be clicked or focused', async ({ page }) => {
    const post = igPosts(page).nth(2);
    await post.scrollIntoViewIfNeeded();
    const urlBefore = page.url();

    // Every link in the blocked post: a click at its position doesn't navigate.
    for (const link of await post.locator('a[href]').all()) {
      const box = await link.boundingBox();
      if (!box) continue; // clipped away by the collapsed strip
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(150);
      expect(page.url()).toBe(urlBefore);
    }

    // Keyboard users can't tab into it either.
    const focused = await post
      .locator('a[href]')
      .first()
      .evaluate((el) => {
        (el as HTMLElement).focus();
        return document.activeElement === el;
      });
    expect(focused).toBe(false);
  });

  test('obscures content media but keeps the avatar as an outline', async ({ page }) => {
    const post = igPosts(page).nth(2);
    await expect(post.locator('img[alt^="Photo"]')).toHaveAttribute('data-nutriguard-media', '');
    await expect(post.locator('img[alt^="Photo"]')).toHaveCSS('filter', /blur\(36px\)/);
    await expect(post.locator('img.avatar')).not.toHaveAttribute('data-nutriguard-media', /.*/);
  });

  test('the blocked strip lights up softly under the pointer', async ({ page }, testInfo) => {
    const post = igPosts(page).nth(2);
    await post.scrollIntoViewIfNeeded();
    const box = await post.boundingBox();
    if (!box) throw new Error('post not visible');

    // Anywhere on the strip, not just over the text.
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2);
    const veil = overlay(post).locator('.veil');
    await expect(veil).toHaveClass(/is-active/);
    const mx = await veil.evaluate((el) => el.style.getPropertyValue('--mx'));
    expect(parseFloat(mx)).toBeGreaterThan(80);
    await screenshot(page, testInfo, 'instagram-hover', post);

    await page.mouse.move(5, 5);
    await expect(veil).not.toHaveClass(/is-active/);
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
    await expect(post.locator('img[alt^="Photo"]')).toHaveCSS('filter', 'none');
    // Expands back to its full height, and its links work again.
    await expect(post).not.toHaveAttribute('data-nutriguard-compact', /.*/);
    await expect.poll(async () => (await post.boundingBox())?.height).toBeGreaterThan(450);
    await expect(post.locator('[inert]')).toHaveCount(0);

    await page.evaluate((html) => {
      const third = document.querySelectorAll('article:has(img)')[2];
      third?.insertAdjacentHTML('afterend', html);
      third?.remove();
    }, instagramPost(3));
    await expect(igPosts(page).nth(2)).toHaveAttribute('data-nutriguard-seq', '3');
    await expectNotBlocked(igPosts(page).nth(2));
  });
});

test.describe('Instagram reels', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('https://www.instagram.com/reels/abc123/');
    await expect(page.locator('.reel-slot').nth(2)).toHaveAttribute('data-nutriguard', 'blocked');
  });

  test('blocks every third reel with dark glass on a dark page', async ({ page }, testInfo) => {
    const reels = page.locator('.reel-slot');
    await expectBlockedIndexes(reels, [2, 5], 'reel', 'dark');
    await screenshot(page, testInfo, 'instagram-reel', reels.nth(2));
  });

  test('the glass surface fits the video and lights up under the pointer', async ({
    page,
  }, testInfo) => {
    const reel = page.locator('.reel-slot').nth(2);
    await reel.scrollIntoViewIfNeeded();
    const host = overlay(reel);
    const hostBox = await host.boundingBox();
    const videoBox = await reel.locator('video').boundingBox();
    expect(hostBox).not.toBeNull();
    expect(videoBox).not.toBeNull();
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(hostBox![key] - videoBox![key])).toBeLessThan(1.5);
    }

    // Anywhere on the reel, not just over the text.
    await page.mouse.move(videoBox!.x + 40, videoBox!.y + 40);
    const veil = host.locator('.veil');
    await expect(veil).toHaveClass(/is-active/);
    const mx = await veil.evaluate((el) => el.style.getPropertyValue('--mx'));
    expect(parseFloat(mx)).toBeLessThan(20);
    await screenshot(page, testInfo, 'instagram-reel-hover', reel);

    await page.mouse.move(2, 2);
    await expect(veil).not.toHaveClass(/is-active/);
  });

  test('blurred reel controls are inert, page controls outside it keep working', async ({
    page,
  }) => {
    const reel = page.locator('.reel-slot').nth(2);
    await reel.scrollIntoViewIfNeeded();

    // The like button sits behind the blur: a click at its position must not reach it.
    const like = reel.locator('button.like');
    const box = await like.boundingBox();
    if (!box) throw new Error('like button not laid out');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(like).not.toHaveAttribute('data-clicked', /.*/);

    // Clicking on the blurred video itself is caught by the glass surface.
    const video = await reel.locator('video').boundingBox();
    if (!video) throw new Error('video not laid out');
    await page.mouse.click(video.x + 30, video.y + 30);
    await expect(reel).toHaveAttribute('data-nutriguard', 'blocked');

    // Instagram's next/previous buttons live outside the reel and are not blurred.
    await page.locator('#next-reel').click();
    await expect(page.locator('#next-reel')).toHaveAttribute('data-clicked', 'true');
  });

  test('"Show anyway" starts the reel, which stayed paused while blocked', async ({ page }) => {
    const reel = page.locator('.reel-slot').nth(2);
    await reel.scrollIntoViewIfNeeded();
    const video = reel.locator('video');
    const isPaused = () => video.evaluate((el: HTMLVideoElement) => el.paused);

    // Like Instagram's autoplay: the blocked reel is held paused.
    await video.evaluate((el: HTMLVideoElement) => void el.play().catch(() => undefined));
    expect(await isPaused()).toBe(true);

    await overlay(reel).locator('.reveal').click();
    await expectNotBlocked(reel);
    await expect.poll(isPaused).toBe(false);
  });
});

test.describe('Instagram reel frames (live model)', () => {
  /** Fake local bridge: the posts themselves are fine, a frame of reel 1 shows a crypto scam. */
  async function fakeBridge(context: BrowserContext, frames: { timeSec: number; image: string }[]) {
    await context.route('http://127.0.0.1:8787/**', async (route) => {
      const { pathname } = new URL(route.request().url());
      const json = (body: object) => route.fulfill({ json: body });
      if (pathname === '/health') {
        return json({ status: 'ok', activeModel: 'distil-lfm2-350m-v7', frameAnalysis: true });
      }
      const body = route.request().postDataJSON() as {
        caption: string;
        frame?: { timeSec: number; image: string };
      };
      if (pathname === '/classify') {
        return json({ action: 'allow', flags: [], reason: 'Fine.', healthScore: 92, grade: 'A' });
      }
      if (pathname === '/classify/frame' && body.frame) {
        frames.push(body.frame);
        // Only reel 1's video "shows" the scam; reel 2's frames have no text to read.
        if (!body.caption.endsWith('1'))
          return json({ verdict: null, frame: { status: 'no_text' } });
        return json({
          action: 'blur',
          flags: ['scam_fomo'],
          reason: 'Promises guaranteed crypto returns.',
          healthScore: 5,
          grade: 'E',
          frame: { timeSec: body.frame.timeSec, status: 'ok' },
        });
      }
      return route.fulfill({ status: 404 });
    });
  }

  test('a frame of a playing reel is read and its verdict blocks the reel', async ({
    context,
    page,
  }) => {
    const frames: { timeSec: number; image: string }[] = [];
    await fakeBridge(context, frames);
    await page.goto('https://www.instagram.com/reels/abc123/?playing');
    const [first, second] = [page.locator('.reel-slot').nth(0), page.locator('.reel-slot').nth(1)];

    // The caption alone is fine, so the reel plays until its first frame (≈1 s) is read.
    await expect(first).toHaveAttribute('data-nutriguard-seq', '1');
    await expect(first).toHaveAttribute('data-nutriguard', 'blocked');
    const card = overlay(first);
    await expect(card).toHaveAttribute('data-layout', 'reel');
    await expect(card.locator('.nutri-letter.is-active')).toHaveText('E');
    await expect(card.locator('.flag')).toHaveText(['Scam / FOMO']);
    await expect(card.locator('.reason')).toHaveText('Promises guaranteed crypto returns.');
    await expect(card.locator('.reveal')).toHaveText('Show reel anyway');
    expect(await first.locator('video').evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);

    // What reached the bridge: a small JPEG taken about a second in.
    expect(frames.length).toBeGreaterThanOrEqual(1);
    expect(frames[0]?.image).toMatch(/^data:image\/jpeg;base64,/);
    expect(frames[0]?.timeSec).toBeGreaterThanOrEqual(0.9);
    expect(frames[0]?.timeSec).toBeLessThan(3);

    // A frame with nothing to read leaves the post's own verdict alone.
    await second.scrollIntoViewIfNeeded();
    await second.locator('video').evaluate((v: HTMLVideoElement) => v.play());
    await expect.poll(() => frames.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
    await expectNotBlocked(second);
  });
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
  await expect(popup.locator('body')).toHaveCSS('background-color', POPUP_BG_LIGHT);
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
  await expect(popup.locator('#policy')).toHaveText('Demo: every 3rd post and reel is flagged.');
  // Blur is the default mode.
  await expect(popup.getByRole('radio', { name: 'Blur' })).toBeChecked();
  await expect(popup.locator('#mode-hint')).toHaveText(
    'Blurred with a reason. You can still reveal them.',
  );
});

test.describe('Destroy mode', () => {
  async function openPopup(context: BrowserContext, extensionId: string): Promise<Page> {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    return popup;
  }

  test('removes flagged posts live, remembers it, and switches back to blur', async ({
    context,
    extensionId,
  }) => {
    const feed = await context.newPage();
    await feed.goto('https://www.instagram.com/');
    const posts = igPosts(feed);
    await expect(posts.nth(2)).toHaveAttribute('data-nutriguard', 'blocked');
    await expect(posts.nth(2)).toBeVisible();

    // Switch to destroy in the popup: the open feed updates without a reload.
    const popup = await openPopup(context, extensionId);
    await popup.getByRole('radio', { name: 'Destroy' }).check();
    await expect(popup.locator('#mode-hint')).toHaveText(
      'Removed from your feed. You won’t see them at all.',
    );
    for (const i of [2, 5]) await expect(posts.nth(i)).toBeHidden();
    for (const i of [0, 1, 3, 4, 6]) await expect(posts.nth(i)).toBeVisible();

    // The choice persists: a fresh page load hides flagged posts from the start.
    await feed.reload();
    await expect(posts.nth(2)).toHaveAttribute('data-nutriguard', 'blocked');
    await expect(posts.nth(2)).toBeHidden();
    await expect(posts.nth(3)).toBeVisible();

    // Back to blur: the post reappears, collapsed to a strip with the blocked overlay.
    await popup.reload();
    await expect(popup.getByRole('radio', { name: 'Destroy' })).toBeChecked();
    await popup.getByRole('radio', { name: 'Blur' }).check();
    await expect(posts.nth(2)).toBeVisible();
    await expect(overlay(posts.nth(2)).locator('.title')).toHaveText('Content blocked');
    await expect(posts.nth(2)).toHaveAttribute('data-nutriguard-compact', '');
    await expect
      .poll(async () => (await posts.nth(2).boundingBox())?.height)
      .toBeLessThanOrEqual(234);
    await expect(posts.nth(2).locator('img[alt^="Photo"]')).toHaveCSS('filter', /blur\(36px\)/);
  });

  test('also removes flagged reels and LinkedIn posts', async ({ context, extensionId }) => {
    const popup = await openPopup(context, extensionId);
    await popup.getByRole('radio', { name: 'Destroy' }).check();

    const reelsPage = await context.newPage();
    await reelsPage.goto('https://www.instagram.com/reels/abc123/');
    const reels = reelsPage.locator('.reel-slot');
    await expect(reels.nth(2)).toHaveAttribute('data-nutriguard', 'blocked');
    await expect(reels.nth(2)).toBeHidden();
    await expect(reels.nth(3)).toBeVisible();

    const linkedin = await context.newPage();
    await linkedin.goto('https://www.linkedin.com/feed/');
    const cards = linkedin.locator('[componentkey^="update-card-focus"]:not(#lazy-card)');
    await expect(cards.nth(2)).toHaveAttribute('data-nutriguard', 'blocked');
    await expect(cards.nth(2)).toBeHidden();
    await expect(cards.nth(1)).toBeVisible();
  });
});

test.describe('Ads', () => {
  async function expectAdBlocked(post: Locator, layout: 'strip' | 'reel') {
    await expect(post).toHaveAttribute('data-nutriguard', 'blocked');
    const card = overlay(post);
    await expect(card).toHaveAttribute('data-layout', layout);
    await expect(card.locator('.title')).toHaveText('Ad blocked');
    await expect(card.locator('.reason')).toHaveText('Sponsored post. You chose to hide ads.');
    await expect(card.locator('.reveal')).toHaveText('Show ad anyway');
    // An ad isn't a model verdict: no Nutri-Score, no flags.
    await expect(card.locator('.nutri-score')).toHaveCount(0);
    await expect(card.locator('.flag')).toHaveCount(0);
  }

  /** Whatever else happens to it, this post must not be treated as an ad. */
  async function expectNotAnAd(post: Locator) {
    await expect(overlay(post).locator('.title', { hasText: 'Ad blocked' })).toHaveCount(0);
  }

  test('blocks Instagram feed ads, not posts that just mention ads', async ({ page }) => {
    await page.goto('https://www.instagram.com/?ads=1');
    await expectAdBlocked(page.locator('article.ad'), 'strip');
    await expectNotAnAd(page.locator('article', { hasText: 'Keine Anzeige' }));
    await expectNotAnAd(igPosts(page).first());
  });

  test('blocks Instagram reel ads', async ({ page }) => {
    await page.goto('https://www.instagram.com/reels/?ads=1');
    const adReel = page.locator('.reel-slot', { has: page.locator('a[href*="ig_redirect"]') });
    await expectAdBlocked(adReel, 'reel');
    await expectNotAnAd(page.locator('.reel-slot').first());
  });

  test('blocks LinkedIn promoted posts, not posts that just mention ads', async ({ page }) => {
    await page.goto('https://www.linkedin.com/feed/?ads=1');
    const cards = page.locator('[componentkey^="update-card"]');
    await expectAdBlocked(cards.nth(1), 'strip'); // "Anzeige" + Sponsored Content icon
    await expectAdBlocked(cards.nth(3), 'strip'); // "Gesponsert • Präsentiert von …"
    await expectNotAnAd(cards.nth(0));
    await expectNotAnAd(cards.nth(2));
  });

  test('the popup switch turns ad blocking off and on live, and counts ads', async ({
    context,
    extensionId,
  }) => {
    const feed = await context.newPage();
    await feed.goto('https://www.instagram.com/?ads=1');
    const ad = feed.locator('article.ad');
    await expectAdBlocked(ad, 'strip');

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await feed.bringToFront();
    await popup.reload();
    const toggle = popup.getByRole('switch', { name: /Block ads/ });
    await expect(toggle).toBeChecked(); // on by default
    await expect(popup.locator('#ads-count')).toHaveText('1 ad');

    await toggle.uncheck();
    await expect(ad).not.toHaveAttribute('data-nutriguard', /.*/);
    await expect(overlay(ad)).toHaveCount(0);
    await expect(popup.locator('#ads-count')).toBeHidden();

    await toggle.check();
    await expectAdBlocked(ad, 'strip');
    await expect(popup.locator('#ads-count')).toHaveText('1 ad');
  });
});
