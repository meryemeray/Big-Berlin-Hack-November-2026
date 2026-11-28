/**
 * Demo blocking policy: block every Nth feed item (post or reel) in the order the
 * user encounters them. Replaced by real classifier actions once the SLM is wired in.
 */
export const BLOCK_EVERY_NTH = 3;

/**
 * Items shorter than this are placeholders (lazy slots, hidden ads, "new posts" pills)
 * and are not counted until they render real content.
 */
export const MIN_POST_HEIGHT = 80;

/** `seq` is the 1-based position of the item in the order it was first seen. */
export function shouldBlock(seq: number, everyNth = BLOCK_EVERY_NTH): boolean {
  return Number.isInteger(seq) && seq > 0 && seq % everyNth === 0;
}
