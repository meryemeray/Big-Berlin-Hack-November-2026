/**
 * DOM events that carry preloaded posts from the page (MAIN world, network-tap.ts)
 * to the extension's content script (ISOLATED world, client.ts).
 * Payloads are JSON strings because object details don't cross between the two worlds.
 */

/** detail: JSON string of PreloadedPost[] */
export const POSTS_EVENT = 'nutriguard:preload-posts';

/** Sent by the content script once it listens; the tap then replays everything it has seen. */
export const READY_EVENT = 'nutriguard:preload-ready';
