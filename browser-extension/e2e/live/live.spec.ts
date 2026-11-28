import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { LIVE_PROFILE_DIR, launchWithExtension } from '../fixtures';

/**
 * Checks the built extension against the REAL Instagram and LinkedIn feeds.
 * Not part of `npm run check`: it needs logged-in accounts and live data.
 *
 *   npm run test:live
 *
 * Uses a dedicated Chromium profile in .auth/live-profile (gitignored). The first
 * run opens a window and waits for you to log in to each site by hand; later runs
 * reuse the session. Nothing is clicked, liked or posted: the test only scrolls
 * and reads the DOM attributes the extension sets.
 */

const LOGIN_TIMEOUT_MS = Number(process.env.LIVE_LOGIN_TIMEOUT_MS ?? 5 * 60_000);
const HEADLESS = process.env.LIVE_HEADLESS === '1';
const MIN_COUNTED = 6; // enough to see two blocks at every 3rd item

// One shared context per worker (workers: 1). A failure on one site does not skip the others.
let context: BrowserContext;

test.beforeAll(async () => {
  context = await launchWithExtension(LIVE_PROFILE_DIR, { headless: HEADLESS });
});

test.afterAll(async () => {
  await context?.close();
});

interface Site {
  name: string;
  url: string;
  /** Session cookie the site sets once logged in (only its presence is checked). */
  sessionCookie: { url: string; name: string };
  kind: 'post' | 'reel';
}

const INSTAGRAM_SESSION = { url: 'https://www.instagram.com', name: 'sessionid' };
const LINKEDIN_SESSION = { url: 'https://www.linkedin.com', name: 'li_at' };

const SITES: Site[] = [
  {
    name: 'Instagram feed',
    url: 'https://www.instagram.com/',
    sessionCookie: INSTAGRAM_SESSION,
    kind: 'post',
  },
  {
    name: 'Instagram reels',
    url: 'https://www.instagram.com/reels/',
    sessionCookie: INSTAGRAM_SESSION,
    kind: 'reel',
  },
  {
    name: 'LinkedIn feed',
    url: 'https://www.linkedin.com/feed/',
    sessionCookie: LINKEDIN_SESSION,
    kind: 'post',
  },
];

async function isLoggedIn(site: Site): Promise<boolean> {
  const cookies = await context.cookies(site.sessionCookie.url);
  return cookies.some((c) => c.name === site.sessionCookie.name);
}

async function waitForLogin(page: Page, site: Site): Promise<void> {
  if (await isLoggedIn(site)) return;
  console.log(
    `\n▶ ${site.name}: log in in the opened browser window (waiting up to ${LOGIN_TIMEOUT_MS / 1000}s)…\n`,
  );
  await expect
    .poll(() => isLoggedIn(site), {
      timeout: LOGIN_TIMEOUT_MS,
      intervals: [2000],
      message: `${site.name}: still on the login page. Run headed (not LIVE_HEADLESS) and log in.`,
    })
    .toBe(true);
  await page.goto(site.url);
}

/** Wheel-scrolls whatever container is under the cursor (LinkedIn scrolls an inner <main>). */
async function scrollFeed(page: Page): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 1280, height: 900 };
  await page.mouse.move(width / 2, height / 2);
  for (let i = 0; i < 20; i++) {
    const counted = await page.locator('[data-nutriguard-seq]').count();
    if (counted >= MIN_COUNTED + 1) return;
    await page.mouse.wheel(0, height * 0.9);
    await page.waitForTimeout(1200);
  }
}

interface ItemState {
  seq: number;
  blocked: boolean;
  hasOverlay: boolean;
  blurred: boolean;
  revealLabel: string | null;
}

const readItems = (page: Page): Promise<ItemState[]> =>
  page.locator('[data-nutriguard-seq]').evaluateAll((els) =>
    els.map((el) => {
      const overlay = el.querySelector(':scope > [data-nutriguard-ui="overlay"]');
      const blurTarget = el.querySelector('[data-nutriguard-blur]');
      return {
        seq: Number(el.getAttribute('data-nutriguard-seq')),
        blocked: el.getAttribute('data-nutriguard') === 'blocked',
        hasOverlay: overlay !== null,
        blurred: blurTarget !== null && getComputedStyle(blurTarget).filter.includes('blur'),
        revealLabel: overlay?.shadowRoot?.querySelector('.reveal')?.textContent ?? null,
      };
    }),
  );

for (const site of SITES) {
  // eslint-disable-next-line no-empty-pattern -- Playwright requires destructuring here
  test(`${site.name}: every 3rd item is blocked and blurred`, async ({}, testInfo) => {
    test.setTimeout(LOGIN_TIMEOUT_MS + 120_000);
    const page = await context.newPage();
    await page.goto(site.url);
    await waitForLogin(page, site);

    await scrollFeed(page);
    const items = await readItems(page);
    console.log(
      `${site.name}: counted ${items.length} in DOM, blocked seq ${items
        .filter((i) => i.blocked)
        .map((i) => i.seq)
        .join(', ')}`,
    );

    expect(
      items.length,
      'feed items detected (adapter selectors still match?)',
    ).toBeGreaterThanOrEqual(3);
    for (const item of items) {
      const shouldBlock = item.seq % 3 === 0;
      expect(item.blocked, `item #${item.seq} blocked`).toBe(shouldBlock);
      if (shouldBlock) {
        expect(item.hasOverlay, `item #${item.seq} has the card`).toBe(true);
        expect(item.blurred, `item #${item.seq} content is blurred`).toBe(true);
        expect(item.revealLabel).toBe(`Show ${site.kind} anyway`);
      }
    }
    expect(
      items.some((i) => i.blocked),
      'at least one item blocked',
    ).toBe(true);

    const blocked = page.locator('[data-nutriguard="blocked"]').first();
    await blocked.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({ path: testInfo.outputPath(`${site.name.replace(/\s+/g, '-')}.png`) });
    await page.close();
  });
}
