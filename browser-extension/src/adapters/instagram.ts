import { altTexts, outermost, OWN_UI_SELECTOR, textOf } from './dom';
import type { FeedAdapter } from './types';

const REEL_LINK = 'a[href*="/reel/"], a[href*="/reels/"]';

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
    const caption =
      textOf(post.querySelector('h1')) || textOf(post.querySelector('ul li span[dir="auto"]'));
    return {
      platform: 'instagram',
      kind: isReel ? 'reel' : 'post',
      author: authorLink ? textOf(authorLink, 60) || null : null,
      caption,
      altText: altTexts(post),
    };
  },
};
