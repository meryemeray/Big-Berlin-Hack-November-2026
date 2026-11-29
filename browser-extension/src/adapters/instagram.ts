import { hasAdLabel } from './ads';
import { altTexts, outermost, OWN_UI_SELECTOR, textOf } from './dom';
import { isInstagramCdnUrl } from './instagram-preload/parse';
import { instagramPermalinkKey, permalinkCandidates } from './instagram-permalink';
import type { FeedAdapter } from './types';

const REEL_LINK = 'a[href*="/reel/"], a[href*="/reels/"]';
const PROFILE_ALT_RE = /profile picture|profilbild/i;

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
    if (t.length > best.length && t.length >= 8) best = t;
  }
  return best;
}

const NON_AUTHOR_PATH_RE = /^\/(?:p|reel|reels|explore|audio|direct|stories|accounts|legal)\b/i;

function extractAuthor(post: HTMLElement): string | null {
  const headerLink = post.querySelector<HTMLAnchorElement>('header a[href^="/"]');
  if (headerLink) {
    const text = textOf(headerLink, 60);
    if (text) return text;
  }
  // Reels have no <header>; look for the first profile link inside the reel container.
  for (const link of post.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')) {
    if (link.closest(OWN_UI_SELECTOR)) continue;
    const href = link.getAttribute('href') ?? '';
    if (href === '/' || NON_AUTHOR_PATH_RE.test(href)) continue;
    const handle = href.replace(/^\/+|\/+$/g, '').split('/')[0];
    if (handle && /^[A-Za-z0-9._]{2,40}$/.test(handle)) return `@${handle}`;
  }
  return null;
}

function extractPrimaryImageUrl(post: HTMLElement): string | undefined {
  let bestUrl: string | undefined;
  let bestArea = 0;
  for (const img of post.querySelectorAll<HTMLImageElement>('img')) {
    if (img.closest('header') || img.closest(OWN_UI_SELECTOR)) continue;
    const src = img.currentSrc || img.getAttribute('src') || '';
    if (!isInstagramCdnUrl(src)) continue;
    if (PROFILE_ALT_RE.test(img.alt || '')) continue;
    const rect = img.getBoundingClientRect();
    const area = (rect.width || img.naturalWidth || 0) * (rect.height || img.naturalHeight || 0);
    if (area >= bestArea) {
      bestArea = area;
      bestUrl = src;
    }
  }
  if (bestUrl) return bestUrl;

  // Reels render <video poster="https://...cdninstagram.com/..."> rather than <img>.
  for (const video of post.querySelectorAll<HTMLVideoElement>('video[poster]')) {
    if (video.closest(OWN_UI_SELECTOR)) continue;
    const poster = video.getAttribute('poster') || '';
    if (isInstagramCdnUrl(poster)) return poster;
  }
  return undefined;
}

/**
 * Every Instagram ad (feed and Reels) has its call-to-action ("Shop now", "Jetzt kaufen")
 * link through Facebook's ad redirect. Language-independent, unlike the label.
 */
const AD_LINK = 'a[href*="facebook.com/ads/"], a[href*="/ads/ig_redirect"]';

function isInstagramAd(post: HTMLElement): boolean {
  // Posts no longer render a <header>, so look for the label anywhere in the post.
  return post.querySelector(AD_LINK) !== null || hasAdLabel(post);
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
    // The post's own permalink wraps its timestamp; a caption can link to other posts or to
    // look-alike sites, so those links only count when no timestamp link exists.
    for (const link of permalinkCandidates(post)) {
      const key = instagramPermalinkKey(link.getAttribute('href'), location.href);
      if (key) return key;
    }
    return null;
  },

  extractSignal(post, location) {
    const isReel = isReelsPage(location) || post.querySelector(REEL_LINK) !== null;
    const caption = extractFallbackCaption(post);
    const cleanedAlts = altTexts(post).filter((alt) => !PROFILE_ALT_RE.test(alt));
    const isAd = isInstagramAd(post);
    return {
      platform: 'instagram',
      kind: isReel ? 'reel' : 'post',
      author: extractAuthor(post),
      caption,
      altText: cleanedAlts,
      isSponsored: isAd,
      isAd,
      imageUrl: extractPrimaryImageUrl(post),
    };
  },

  isAd: isInstagramAd,
};
