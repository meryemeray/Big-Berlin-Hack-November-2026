import type { Platform, PostKind, PostSignal } from '../core/types';

/**
 * A site adapter knows how to find feed items on one platform and scrape a
 * text signal from them. Keep selectors semantic (roles, hrefs, data attributes,
 * test ids) rather than hashed class names, which change on every deploy.
 */
export interface FeedAdapter {
  platform: Platform;
  matchesHost(hostname: string): boolean;
  /** What kind of item the current page is a feed of (used for UI copy). */
  pageKind(location: Location): PostKind;
  /** Feed items currently in the DOM, in feed order, outermost containers only. */
  findPosts(root: ParentNode, location: Location): HTMLElement[];
  /**
   * Stable id for a post (permalink, URN, ...) so a post that the site unmounts and
   * re-mounts while scrolling keeps its decision. `null` if none can be found.
   */
  postKey(post: HTMLElement): string | null;
  extractSignal(post: HTMLElement, location: Location): PostSignal;
  /** True if the post is a paid ad (the site's own "Sponsored" / "Anzeige" marker). */
  isAd(post: HTMLElement): boolean;
}
