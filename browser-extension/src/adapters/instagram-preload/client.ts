/**
 * Content-script side of the preload tap (ISOLATED world, the extension's normal content script).
 *
 *   const index = new PreloadIndex();
 *   subscribePreloadedPosts((posts) => {
 *     for (const post of posts) {
 *       index.add(post);
 *       classifyAhead(post.signal); // send to the local model now, seconds before the post is shown
 *     }
 *   });
 *   // later, when a feed <article> appears:
 *   const id = index.idForArticle(article); // look up the cached verdict by this id
 */
import { POSTS_EVENT, READY_EVENT } from './events';
import { isInstagramCdnUrl, mediaKeyFromUrl } from './parse';
import type { PreloadedPost } from './types';
import { instagramPermalinkKey, permalinkCandidates } from '../instagram-permalink';

const MAX_SEEN_IDS = 2_000;
const MAX_PRELOAD_MEDIA = 20;
const MAX_PRELOAD_TEXT_CHARS = 8_000;

/**
 * Calls `onPosts` with each new batch of preloaded posts, each post only once.
 * Call it at document_start. Returns a function that stops listening.
 */
export function subscribePreloadedPosts(onPosts: (posts: PreloadedPost[]) => void): () => void {
  const seen = new Set<string>();
  const handler = (event: Event): void => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (typeof detail !== 'string') return;
    let data: unknown;
    try {
      data = JSON.parse(detail);
    } catch {
      return;
    }
    if (!Array.isArray(data)) return;
    const fresh = data.filter(isPreloadedPost).filter((post) => {
      if (seen.has(post.signal.id)) return false;
      seen.add(post.signal.id);
      while (seen.size > MAX_SEEN_IDS) {
        const oldest = seen.values().next().value;
        if (!oldest) break;
        seen.delete(oldest);
      }
      return true;
    });
    if (fresh.length > 0) onPosts(fresh);
  };
  document.addEventListener(POSTS_EVENT, handler);
  // Ask the tap to replay posts it saw before we started listening.
  document.dispatchEvent(new CustomEvent(READY_EVENT));
  return () => document.removeEventListener(POSTS_EVENT, handler);
}

/**
 * Remembers preloaded posts and finds the post shown in a feed `<article>`.
 *
 * Instagram keeps only ~8 posts in the page: posts that scroll far away are removed and
 * rebuilt as new elements when you scroll back. So key everything (verdicts, "Reveal anyway",
 * Undo) by post id, never by element.
 */
const MAX_INDEX_POSTS = 200;

export class PreloadIndex {
  private readonly posts = new Map<string, PreloadedPost>();
  private readonly idByMediaKey = new Map<string, string>();

  add(post: PreloadedPost): void {
    const id = post.signal.id;
    if (this.posts.has(id)) this.posts.delete(id);
    this.posts.set(id, post);
    for (const key of post.mediaKeys) this.idByMediaKey.set(key, id);

    while (this.posts.size > MAX_INDEX_POSTS) {
      const oldestKey = this.posts.keys().next().value;
      if (!oldestKey) break;
      const evicted = this.posts.get(oldestKey);
      this.posts.delete(oldestKey);
      if (evicted) {
        for (const mKey of evicted.mediaKeys) {
          if (this.idByMediaKey.get(mKey) === oldestKey) this.idByMediaKey.delete(mKey);
        }
      }
    }
  }

  get(id: string): PreloadedPost | undefined {
    return this.posts.get(id);
  }

  get size(): number {
    return this.posts.size;
  }

  all(): PreloadedPost[] {
    return [...this.posts.values()];
  }

  /**
   * Post id for a feed `<article>`: from its /p/ or /reel/ link, or, for ads (which have no
   * such link), from its image file names. Returns the link's code even when that post wasn't
   * preloaded (e.g. on a single-post page), so callers can fall back to reading the page.
   */
  idForArticle(article: Element): string | null {
    const code = postCodeFromArticle(article);
    if (code && this.posts.has(code)) return code;
    for (const key of mediaKeysFromArticle(article)) {
      const id = this.idByMediaKey.get(key);
      if (id) return id;
    }
    return code;
  }

  /** The preloaded post shown in `article`, or null if its data wasn't seen. */
  findForArticle(article: Element): PreloadedPost | null {
    const id = this.idForArticle(article);
    return id ? (this.posts.get(id) ?? null) : null;
  }
}

/**
 * Shortcode from the article's own instagram.com permalink (`/p/<code>`, `/reel/<code>`).
 * Links to other hosts never count, so a crafted link cannot match another post's preloaded data.
 */
export function postCodeFromArticle(article: Element): string | null {
  for (const link of permalinkCandidates(article)) {
    const key = instagramPermalinkKey(link.getAttribute('href'), location.href);
    if (key) return key.slice(key.lastIndexOf('/') + 1);
  }
  return null;
}

/** Image file names used inside the article (src and srcset). */
export function mediaKeysFromArticle(article: Element): string[] {
  const keys = new Set<string>();
  for (const img of article.querySelectorAll('img')) {
    const urls = [img.currentSrc, img.getAttribute('src') ?? ''];
    for (const part of (img.getAttribute('srcset') ?? '').split(',')) {
      urls.push(part.trim().split(/\s+/)[0] ?? '');
    }
    for (const url of urls) {
      const key = url ? mediaKeyFromUrl(url) : null;
      if (key) keys.add(key);
    }
  }
  return [...keys];
}

/**
 * Re-validates every field crossing the MAIN -> ISOLATED world CustomEvent boundary.
 * Why: page scripts share the MAIN world and could forge CustomEvents with arbitrary URLs
 * or oversized strings; re-checking CDN allowlists here prevents untrusted page scripts from
 * smuggling non-CDN URLs into the local OCR/STT bridges.
 */
function isPreloadedPost(value: unknown): value is PreloadedPost {
  if (value === null || typeof value !== 'object') return false;
  const post = value as Partial<PreloadedPost>;
  const signal = post.signal;
  return (
    signal !== null &&
    typeof signal === 'object' &&
    typeof signal.id === 'string' &&
    signal.id.length > 0 &&
    signal.id.length <= 128 &&
    typeof signal.author === 'string' &&
    signal.author.length <= 256 &&
    typeof signal.caption === 'string' &&
    signal.caption.length <= MAX_PRELOAD_TEXT_CHARS &&
    typeof signal.altText === 'string' &&
    signal.altText.length <= MAX_PRELOAD_TEXT_CHARS &&
    typeof signal.isSponsored === 'boolean' &&
    (signal.isAd === undefined || typeof signal.isAd === 'boolean') &&
    (signal.isSuggested === undefined || typeof signal.isSuggested === 'boolean') &&
    (signal.isFollowing === undefined || typeof signal.isFollowing === 'boolean') &&
    (signal.adLinkText === undefined ||
      (typeof signal.adLinkText === 'string' && signal.adLinkText.length <= 500)) &&
    (signal.audioTitle === undefined ||
      (typeof signal.audioTitle === 'string' && signal.audioTitle.length <= 500)) &&
    (signal.mediaType === undefined ||
      signal.mediaType === 'photo' ||
      signal.mediaType === 'video' ||
      signal.mediaType === 'carousel' ||
      signal.mediaType === 'reel' ||
      signal.mediaType === 'unknown') &&
    Array.isArray(post.media) &&
    post.media.length <= MAX_PRELOAD_MEDIA &&
    post.media.every(
      (item) =>
        item !== null &&
        typeof item === 'object' &&
        typeof item.imageUrl === 'string' &&
        isInstagramCdnUrl(item.imageUrl) &&
        (item.audioUrl === undefined ||
          (typeof item.audioUrl === 'string' && isInstagramCdnUrl(item.audioUrl))) &&
        (item.videoUrl === undefined ||
          (typeof item.videoUrl === 'string' && isInstagramCdnUrl(item.videoUrl))),
    ) &&
    Array.isArray(post.mediaKeys) &&
    post.mediaKeys.length <= MAX_PRELOAD_MEDIA * 4 &&
    post.mediaKeys.every((key) => typeof key === 'string' && key.length <= 256)
  );
}
