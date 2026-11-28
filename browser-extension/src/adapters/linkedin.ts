import { hasAdLabel } from './ads';
import { altTexts, outermost, textOf } from './dom';
import type { FeedAdapter } from './types';

/**
 * Feed cards. LinkedIn's current markup (late 2026) has hashed classes and no URNs:
 * each post is a `role="listitem"` whose `componentkey` starts with "update-card".
 * The older URN-based markup is kept as a fallback for accounts still on it.
 */
const POST_SELECTORS = [
  '[role="listitem"][componentkey^="update-card"]',
  '[data-urn^="urn:li:activity:"]',
  '[data-id^="urn:li:activity:"]',
  '[data-urn^="urn:li:aggregate:"]',
  '.feed-shared-update-v2',
].join(', ');

const AUTHOR_SELECTORS = [
  '.update-components-actor__title',
  '.update-components-actor__name',
  'a[href*="/in/"]',
  'a[href*="/company/"]',
].join(', ');

const COMMENTARY_SELECTORS = [
  '[data-testid="expandable-text-box"]',
  '.update-components-text',
  '.feed-shared-update-v2__description',
].join(', ');

/**
 * Promoted posts carry an icon labelled "Sponsored Content …" (left in English even in the
 * German UI) next to the "Anzeige" / "Promoted" label.
 */
const SPONSORED_MARKER = '[aria-label*="Sponsored Content" i]';

function isLinkedInAd(post: HTMLElement): boolean {
  return post.querySelector(SPONSORED_MARKER) !== null || hasAdLabel(post);
}

/** "Jane Doe • 2." / "Jane Doe Verified" → "Jane Doe" */
function cleanAuthor(raw: string): string {
  return raw.split('•')[0]?.trim() ?? '';
}

export const linkedinAdapter: FeedAdapter = {
  platform: 'linkedin',

  matchesHost: (hostname) => hostname === 'linkedin.com' || hostname.endsWith('.linkedin.com'),

  pageKind: () => 'post',

  findPosts(root) {
    return outermost(root.querySelectorAll<HTMLElement>(POST_SELECTORS));
  },

  postKey(post) {
    return (
      post.getAttribute('componentkey') ??
      post.getAttribute('data-urn') ??
      post.getAttribute('data-id') ??
      null
    );
  },

  extractSignal(post) {
    const author = cleanAuthor(textOf(post.querySelector(AUTHOR_SELECTORS), 120));
    return {
      platform: 'linkedin',
      kind: 'post',
      author: author || null,
      caption: textOf(post.querySelector(COMMENTARY_SELECTORS)),
      altText: altTexts(post),
      isSponsored: isLinkedInAd(post),
      isAd: isLinkedInAd(post),
    };
  },

  isAd: isLinkedInAd,
};
