import { altTexts, outermost, OWN_UI_SELECTOR, textOf } from './dom';
import type { FeedAdapter } from './types';

const REEL_LINK = 'a[href*="/reel/"], a[href*="/reels/"]';
const PROFILE_ALT_RE = /profile picture|profilbild/i;
const SAFE_IG_CDN_RE = /^https:\/\/[^/]+\.(?:cdninstagram\.com|fbcdn\.net)\//i;

function isReelsPage(location: Location): boolean {
  return /^\/reels?\//.test(location.pathname);
}

/**
 * On /reels/ there are no <article>s. Each reel is the outermost ancestor of a
 * <video> that does not also contain a sibling reel's video.
 */
function findReelContainers(root: ParentNode): HTMLElement[] {
  const containers: HTMLElement[] = [];
  for (const video of root.querySelectorAll('video')) {
    if (video.closest(OWN_UI_SELECTOR)) continue;
    let unit: HTMLElement = video;
    let parent = unit.parentElement;
    while (
      parent &&
      parent.tagName !== 'MAIN' &&
      parent !== document.body &&
      parent.querySelectorAll('video').length === 1
    ) {
      unit = parent;
      parent = unit.parentElement;
    }
    // A bare <video> can't host an overlay child; skip until it has its own wrapper.
    if (unit !== video) containers.push(unit);
  }
  return containers;
}

function extractFallbackCaption(post: HTMLElement): string {
  const direct =
    textOf(post.querySelector('h1')) || textOf(post.querySelector('ul li span[dir="auto"]'));
  if (direct) return direct;

  // Fallback for Instagram home feed & Reels where captions live in span[dir="auto"] blocks.
  let best = '';
  for (const el of post.querySelectorAll('span[dir="auto"], div[dir="auto"]')) {
    if (el.closest('header') || el.closest(OWN_UI_SELECTOR)) continue;
    const t = textOf(el, 800);
    if (t.length > best.length && t.length >= 16) best = t;
  }
  return best;
}

function extractPrimaryImageUrl(post: HTMLElement): string | undefined {
  let bestUrl: string | undefined;
  let bestArea = 0;
  for (const img of post.querySelectorAll<HTMLImageElement>('img')) {
    if (img.closest('header') || img.closest(OWN_UI_SELECTOR)) continue;
    const src = img.currentSrc || img.getAttribute('src') || '';
    if (!SAFE_IG_CDN_RE.test(src)) continue;
    if (PROFILE_ALT_RE.test(img.alt || '')) continue;
    const rect = img.getBoundingClientRect();
    const area = (rect.width || img.naturalWidth || 0) * (rect.height || img.naturalHeight || 0);
    if (area >= bestArea) {
      bestArea = area;
      bestUrl = src;
    }
  }
  return bestUrl;
}

export const instagramAdapter: FeedAdapter = {
  platform: 'instagram',

  matchesHost: (hostname) => hostname === 'instagram.com' || hostname.endsWith('.instagram.com'),

  pageKind: (location) => (isReelsPage(location) ? 'reel' : 'post'),

  findPosts(root, location) {
    if (isReelsPage(location)) return outermost(findReelContainers(root));
    // Home feed, profile grid overlays and /p/ permalinks all render <article>s.
    return outermost(root.querySelectorAll<HTMLElement>('article'));
  },

  postKey(post) {
    const permalink = post.querySelector<HTMLAnchorElement>(`a[href*="/p/"], ${REEL_LINK}`);
    if (!permalink) return null;
    // Normalise "/user/p/abc/?img_index=1" and "/p/abc/" to the same key.
    const match = new URL(permalink.href, location.href).pathname.match(/\/(p|reels?)\/[^/]+/);
    return match ? match[0] : null;
  },

  extractSignal(post, location) {
    const isReel = isReelsPage(location) || post.querySelector(REEL_LINK) !== null;
    const authorLink = post.querySelector<HTMLAnchorElement>('header a[href^="/"]');
    const caption = extractFallbackCaption(post);
    const cleanedAlts = altTexts(post).filter((alt) => !PROFILE_ALT_RE.test(alt));
    const headerSnippet = textOf(post.querySelector('header'), 160);
    const isAd = /\b(Sponsored|Gesponsert|Ad|Paid partnership)\b/i.test(headerSnippet);
    return {
      platform: 'instagram',
      kind: isReel ? 'reel' : 'post',
      author: authorLink ? textOf(authorLink, 60) || null : null,
      caption,
      altText: cleanedAlts,
      isSponsored: isAd,
      isAd,
      imageUrl: extractPrimaryImageUrl(post),
    };
  },
};
