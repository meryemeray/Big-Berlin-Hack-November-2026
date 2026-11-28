import type { BrowserContext } from '@playwright/test';

/**
 * Minimal stand-ins for the real feeds. They copy the landmarks the adapters rely
 * on, as observed on the live sites in Nov 2026 (see e2e/live for checks against
 * the real thing). Served through request routing, so the real hosts (and their
 * HSTS / login walls) are never contacted.
 */

export function instagramPost(i: number): string {
  return `
<article style="margin:20px auto;width:470px;border:1px solid #dbdbdb;background:#fff">
  <header style="display:flex;align-items:center;gap:8px;padding:10px;font:600 14px system-ui">
    <img class="avatar" alt="user${i} profile picture" style="width:32px;height:32px;border-radius:50%;background:#ccc">
    <a href="/user${i}/">user${i}</a>
  </header>
  <img alt="Photo ${i}: text that says GUARANTEED PROFIT"
       style="display:block;width:470px;height:420px;background:hsl(${i * 55} 70% 60%)">
  <a href="/p/post${i}/" style="display:block;padding:4px 10px;font:12px system-ui">1 day ago</a>
  <h1 style="margin:0;padding:10px;font:14px system-ui">Post ${i}: DM me for 10x returns</h1>
</article>`;
}

/** Instagram keeps empty <article>s around (hidden ads, recycled slots). */
const instagramPlaceholder = '<article style="height:0;overflow:hidden"></article>';

function instagramReel(i: number): string {
  return `
<div class="reel-slot" style="height:100vh;display:flex;justify-content:center;align-items:center">
  <div class="reel" style="display:flex;align-items:flex-end;gap:12px"><div>
    <video muted playsinline style="display:block;width:360px;height:640px;background:hsl(${i * 70} 70% 45%)"></video>
  </div>
  <button class="like" aria-label="Like" onclick="this.dataset.clicked = 'true'"
          style="width:40px;height:40px;margin-bottom:80px;border-radius:50%">♥</button>
  <span>reel ${i}</span></div>
</div>`;
}

/** Instagram's next-reel button lives outside the reels, fixed to the right edge. */
const instagramReelNav = `
<button id="next-reel" aria-label="Next" onclick="this.dataset.clicked = 'true'"
        style="position:fixed;z-index:10;right:24px;top:50%;width:40px;height:40px;border-radius:50%">↓</button>`;

/** Current LinkedIn markup: hashed classes, componentkey ids, display:contents wrappers. */
export function linkedinCard(i: number, height = 320): string {
  return `
<div role="listitem" componentkey="update-card-focus${i}" class="card" style="margin:12px auto;width:550px;background:#fff;border:1px solid #e0e0e0;border-radius:8px">
  <div data-display-contents="true" style="display:contents">
    <div class="card-body" style="padding:12px;min-height:${height}px;font:14px system-ui">
      <h2 style="position:absolute;width:1px;height:1px;overflow:hidden">Feed post</h2>
      <a href="/in/person-${i}/" style="font-weight:600">Person ${i} • 2nd</a>
      <p data-testid="expandable-text-box">I fired my whole team and revenue went 10x. Agree? #post${i}</p>
    </div>
  </div>
</div>`;
}

const linkedinNonPost = `
<div role="listitem" style="margin:12px auto;width:550px;height:100px;background:#fff">Start a post</div>`;

/** A lazy slot LinkedIn later fills in; starts 2px high. */
const linkedinPlaceholder = `
<div role="listitem" componentkey="update-card-focuslazy" id="lazy-card" style="margin:0 auto;width:550px;height:2px;background:#fff"></div>`;

/** Older URN-based LinkedIn markup, still supported as a fallback. */
function linkedinLegacyPost(i: number): string {
  return `
<div data-urn="urn:li:activity:${i}" style="margin:12px auto;width:550px;background:#fff;border:1px solid #e0e0e0;border-radius:8px">
  <div style="padding:12px"><span class="update-components-actor__title" style="font:600 14px system-ui">Person ${i}</span></div>
  <div class="update-components-text" style="height:280px;padding:12px;font:14px system-ui">
    I fired my whole team and revenue went 10x. Agree? #post${i}
  </div>
  <div data-urn="urn:li:activity:comment-${i}" style="padding:12px">A nested comment card</div>
</div>`;
}

const page = (main: string, background = '#fafafa', mainStyle = '') =>
  `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:${background}"><main id="workspace" style="${mainStyle}">${main}</main></body></html>`;

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

export async function routeMockFeeds(context: BrowserContext): Promise<void> {
  await context.route('https://www.instagram.com/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith('/reels/')) {
      return route.fulfill({
        contentType: 'text/html',
        body: page(instagramReelNav + range(7).map(instagramReel).join(''), '#000'),
      });
    }
    const posts = range(7).map(instagramPost);
    posts.splice(2, 0, instagramPlaceholder); // between post 2 and post 3
    return route.fulfill({ contentType: 'text/html', body: page(posts.join('')) });
  });

  await context.route('https://www.linkedin.com/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith('/legacy-feed/')) {
      return route.fulfill({
        contentType: 'text/html',
        body: page(range(4).map(linkedinLegacyPost).join(''), '#f4f2ee'),
      });
    }
    const cards = range(6).map((i) => linkedinCard(i));
    cards.splice(1, 0, linkedinPlaceholder); // between card 1 and card 2
    // LinkedIn scrolls an inner <main>, not the window.
    return route.fulfill({
      contentType: 'text/html',
      body: page(
        linkedinNonPost + cards.join(''),
        '#f4f2ee',
        'height:100vh;overflow-y:auto;position:relative',
      ),
    });
  });
}
