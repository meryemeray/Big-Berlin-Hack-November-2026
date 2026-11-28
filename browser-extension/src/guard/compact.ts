/**
 * Collapses a blocked feed post to a short strip (and back) with a smooth height
 * animation. The clamp itself lives in the content-script stylesheet, keyed off
 * COMPACT_ATTR, so it survives the site re-rendering the post's inline styles.
 */

export const COMPACT_ATTR = 'data-nutriguard-compact';
/** Keep in sync with `max-height` in entrypoints/feed.content/style.css. */
export const COMPACT_HEIGHT = 230;
/** Posts already about this short are left as they are. */
const MIN_SAVING = 40;
const DURATION_MS = 450;
const EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function collapse(post: HTMLElement): void {
  if (post.hasAttribute(COMPACT_ATTR)) return;
  const height = post.getBoundingClientRect().height;
  if (height <= COMPACT_HEIGHT + MIN_SAVING) return;

  if (!reducedMotion()) {
    // Start the CSS transition from the current height instead of from `none`.
    post.style.maxHeight = `${height}px`;
    void post.offsetHeight;
  }
  post.setAttribute(COMPACT_ATTR, '');
  post.style.maxHeight = '';
}

export function expand(post: HTMLElement): void {
  if (!post.hasAttribute(COMPACT_ATTR)) return;
  const from = post.getBoundingClientRect().height;
  post.removeAttribute(COMPACT_ATTR);
  if (reducedMotion()) return;

  const to = post.scrollHeight; // natural height, read before re-clamping
  post.style.overflow = 'hidden';
  post.style.maxHeight = `${from}px`;
  void post.offsetHeight;
  post.style.transition = `max-height ${DURATION_MS}ms ${EASING}`;
  post.style.maxHeight = `${to}px`;
  setTimeout(() => {
    post.style.removeProperty('max-height');
    post.style.removeProperty('overflow');
    post.style.removeProperty('transition');
  }, DURATION_MS + 50);
}
