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

/** "Jane Doe • 2." / "Jane Doe Verified" → "Jane Doe" */
function cleanAuthor(raw: string): string {
  return raw.split('•')[0]?.trim() ?? '';
}

/**
 * LinkedIn shows the connection degree after the name: "Jane Doe • 1st" in English,
 * "• 1." in German, "• 1er" in French, "• 1.º" / "• 1°" elsewhere. Not "• 10th" or "• 2nd".
 */
export function isFirstDegree(actorText: string): boolean {
  return /•\s*1(?:st|\.?\s*(?:er|º|°)|\.)(?!\d)/i.test(actorText);
}

/**
 * Labels LinkedIn puts at the top of ads and of posts from outside your network. Each sits in
 * its own element, right after the name ("Bitwarden" + "Promoted"), so the card's text reads
 * "BitwardenPromoted": match whole text pieces, not words in the card's text.
 */
const PROMOTED_RE =
  /^(?:Promoted|Sponsored|Gesponsert|Anzeige|Sponsoris[ée]|Promocionado)(?:\s+(?:by|von|par|por)\b.*)?$/i;
const SUGGESTED_RE = /^(?:Suggested|Vorgeschlagen|Sugg[ée]r[ée]|Sugerido)$/i;
/** The labels only appear among the card's first few text pieces, above the post text. */
const HEADER_TEXT_PIECES = 40;

/** What the top of a feed card says about whose post it is. */
export function linkedinPostOrigin(actorText: string, headerPieces: readonly string[]) {
  const isAd = headerPieces.some((piece) => PROMOTED_RE.test(piece));
  const isSuggested = headerPieces.some((piece) => SUGGESTED_RE.test(piece));
  return { isAd, isSuggested, isFollowing: isFirstDegree(actorText) && !isAd && !isSuggested };
}

/**
 * The post author's link. LinkedIn's current cards hold several profile links: the avatar
 * (no text), "Jane Doe likes this" above someone else's post, and the author's name with
 * the degree ("Jane Doe • 2nd"). Prefer the one with the degree, then any with a name.
 */
function actorOf(post: HTMLElement): Element | null {
  const links = [...post.querySelectorAll(AUTHOR_SELECTORS)];
  return (
    links.find((el) => el.textContent?.includes('•')) ??
    links.find((el) => /\p{L}/u.test(el.textContent ?? '')) ??
    null
  );
}

/** The card's first non-empty text pieces, each trimmed ("Promoted", "Jane Doe", "• 2nd"…). */
function headerPieces(post: HTMLElement): string[] {
  const pieces: string[] = [];
  const walker = document.createTreeWalker(post, NodeFilter.SHOW_TEXT);
  for (
    let node = walker.nextNode();
    node && pieces.length < HEADER_TEXT_PIECES;
    node = walker.nextNode()
  ) {
    const text = node.textContent?.replace(/\s+/g, ' ').trim();
    if (text) pieces.push(text);
  }
  return pieces;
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
    const actor = actorOf(post);
    const actorText = textOf(actor, 120);
    const author = cleanAuthor(actorText);
    // Older markup keeps the degree next to the name instead of inside the link.
    const origin = linkedinPostOrigin(
      `${actorText} ${textOf(actor?.parentElement, 160)}`,
      headerPieces(post),
    );
    return {
      platform: 'linkedin',
      kind: 'post',
      author: author || null,
      caption: textOf(post.querySelector(COMMENTARY_SELECTORS)),
      altText: altTexts(post),
      isSponsored: origin.isAd,
      isAd: origin.isAd,
      isSuggested: origin.isSuggested,
      isFollowing: origin.isFollowing,
    };
  },
};
