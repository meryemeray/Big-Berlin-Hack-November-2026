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

/**
 * The author's unique profile handle, read from the profile link: `/in/jane-doe-4b2a/` →
 * `@jane-doe-4b2a`, `/company/acme/` → `@company/acme`. Display names are not unique (anyone
 * can call themselves "Jane Doe"), so the name is never used as the author: an allowlisted
 * name would otherwise let any look-alike account skip the filters.
 */
const PROFILE_PATH_RE = /^\/(in|company)\/([A-Za-z0-9%_-]{1,100})\/?$/;

export function linkedinProfileHandle(href: string | null | undefined): string | null {
  if (!href) return null;
  let url: URL;
  try {
    url = new URL(href, 'https://www.linkedin.com');
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || (host !== 'linkedin.com' && !host.endsWith('.linkedin.com'))) {
    return null;
  }
  const match = PROFILE_PATH_RE.exec(url.pathname);
  if (!match) return null;
  let slug: string;
  try {
    slug = decodeURIComponent(match[2] ?? '').toLowerCase();
  } catch {
    return null;
  }
  if (!/^[\p{L}\p{N}_-]{1,100}$/u.test(slug)) return null;
  return match[1] === 'company' ? `@company/${slug}` : `@${slug}`;
}

/** The profile link the actor element is, sits in, or holds. */
function actorHandle(actor: Element | null): string | null {
  if (!actor) return null;
  const link =
    actor.closest('a[href]') ?? actor.querySelector('a[href*="/in/"], a[href*="/company/"]');
  return linkedinProfileHandle(link?.getAttribute('href'));
}

/**
 * LinkedIn shows the connection degree after the name: "Jane Doe • 1st" in English,
 * "• 1." in German, "• 1er" in French, "• 1.º" / "• 1°" elsewhere. Not "• 10th" or "• 2nd".
 */
export function isFirstDegree(actorText: string): boolean {
  return /•\s*1(?:st|\.?\s*(?:er|º|°)|\.)(?!\d)/i.test(actorText);
}

/**
 * The label LinkedIn puts above posts from outside your network. It sits in its own element
 * next to the name, so the card's text reads "JaneSuggested": match whole text pieces, not
 * words in the card's text. (Ads are detected by isLinkedInAd.)
 */
const SUGGESTED_RE = /^(?:Suggested|Vorgeschlagen|Sugg[ée]r[ée]|Sugerido)$/i;
/** The label only appears among the card's first few text pieces, above the post text. */
const HEADER_TEXT_PIECES = 40;

/**
 * Whose post this is. A connection's own post counts as theirs; an ad or a suggested post
 * never does, even from a connection.
 */
export function linkedinPostOrigin(
  actorText: string,
  headerPieces: readonly string[],
  isAd: boolean,
) {
  const isSuggested = headerPieces.some((piece) => SUGGESTED_RE.test(piece));
  return { isSuggested, isFollowing: isFirstDegree(actorText) && !isAd && !isSuggested };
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

/** The card's first non-empty text pieces, each trimmed ("Suggested", "Jane Doe", "• 2nd"…). */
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
    const author = actorHandle(actor);
    const isAd = isLinkedInAd(post);
    // Older markup keeps the degree next to the name instead of inside the link.
    const origin = linkedinPostOrigin(
      `${actorText} ${textOf(actor?.parentElement, 160)}`,
      headerPieces(post),
      isAd,
    );
    return {
      platform: 'linkedin',
      kind: 'post',
      author,
      caption: textOf(post.querySelector(COMMENTARY_SELECTORS)),
      altText: altTexts(post),
      isSponsored: isAd,
      isAd,
      isSuggested: origin.isSuggested,
      isFollowing: origin.isFollowing,
    };
  },

  isAd: isLinkedInAd,
};
