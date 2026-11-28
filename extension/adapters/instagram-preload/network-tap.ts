/**
 * Instagram preload tap. Load it as a content script with
 *   "world": "MAIN", "run_at": "document_start"
 * so it runs inside the page before Instagram's own code.
 *
 * It reads the feed data as it arrives, before any post is drawn:
 *   1. the first posts, embedded in the HTML as <script type="application/json" data-sjs> blocks
 *   2. every later page, from /graphql/query responses (XHR, with fetch as a fallback)
 * and passes the posts to the content script via POSTS_EVENT (see client.ts).
 *
 * Read-only: it never changes, blocks or delays a request or response, and it sends
 * nothing off the device. Every hook is wrapped so a failure here can't break Instagram.
 */
import { POSTS_EVENT, READY_EVENT } from './events';
import { FEED_KEY, parseResponseText, postsFromJson } from './parse';
import type { PreloadedPost } from './types';

const GRAPHQL_URL_RE = /\/graphql(?:\/query)?\/?(?:[?#]|$)/;
const MAX_REPLAY_BUFFER = 300;

declare global {
  interface Window {
    __nutriguardPreloadTap?: boolean;
  }
}

if (!window.__nutriguardPreloadTap) {
  window.__nutriguardPreloadTap = true;
  installTap();
}

function installTap(): void {
  const buffer: PreloadedPost[] = [];

  const dispatch = (posts: PreloadedPost[]): void => {
    document.dispatchEvent(new CustomEvent(POSTS_EVENT, { detail: JSON.stringify(posts) }));
  };

  const emit = (posts: PreloadedPost[]): void => {
    if (posts.length === 0) return;
    buffer.push(...posts);
    if (buffer.length > MAX_REPLAY_BUFFER) buffer.splice(0, buffer.length - MAX_REPLAY_BUFFER);
    dispatch(posts);
  };

  // The content script may start listening after we've already seen posts: replay on request.
  document.addEventListener(READY_EVENT, () => {
    if (buffer.length > 0) dispatch(buffer);
  });

  tapInlineBlocks(emit);
  tapXhr(emit);
  tapFetch(emit);
}

/** 1. Posts embedded in the HTML. The parser streams these blocks in, so retry until complete. */
function tapInlineBlocks(emit: (posts: PreloadedPost[]) => void): void {
  const done = new WeakSet<Element>();

  const read = (el: Element, final: boolean): void => {
    if (done.has(el) || el.getAttribute('type') !== 'application/json') return;
    const text = el.textContent ?? '';
    const expectedLength = Number(el.getAttribute('data-content-len') ?? 0);
    if (!final && expectedLength > 0 && text.length < expectedLength) return; // still streaming
    if (!text.includes(FEED_KEY)) {
      if (final || expectedLength > 0) done.add(el);
      return;
    }
    let doc: unknown;
    try {
      doc = JSON.parse(text);
    } catch {
      if (final) done.add(el);
      return; // incomplete: try again on the next mutation or at DOMContentLoaded
    }
    done.add(el);
    emit(postsFromJson(doc, 'inline-html'));
  };

  const sweep = (final: boolean): void => {
    try {
      document.querySelectorAll('script[type="application/json"]').forEach((el) => read(el, final));
    } catch {
      /* never break the page */
    }
  };

  const observer = new MutationObserver((records) => {
    try {
      for (const record of records) {
        // Text being appended to a <script> shows up as a mutation on the script itself.
        if (record.target.nodeName === 'SCRIPT') read(record.target as Element, false);
        record.addedNodes.forEach((node) => {
          if (node.nodeName === 'SCRIPT') read(node as Element, false);
        });
      }
    } catch {
      /* never break the page */
    }
  });
  observer.observe(document, { childList: true, subtree: true });

  sweep(false); // in case we were injected late
  document.addEventListener('DOMContentLoaded', () => sweep(true), { once: true });
  // The feed blocks are all part of the initial HTML; later pages come over the network.
  window.addEventListener(
    'load',
    () => {
      sweep(true);
      observer.disconnect();
    },
    { once: true },
  );
}

/** 2. Later pages. Instagram's feed pagination (PolarisFeedRootPaginationCachedQuery) uses XHR. */
function tapXhr(emit: (posts: PreloadedPost[]) => void): void {
  const proto = XMLHttpRequest.prototype;
  const originalOpen = proto.open as (this: XMLHttpRequest, ...args: unknown[]) => void;
  const tapped = new WeakSet<XMLHttpRequest>();

  function onReadyStateChange(this: XMLHttpRequest): void {
    if (this.readyState !== XMLHttpRequest.DONE) return;
    try {
      const type = this.responseType;
      const text =
        type === '' || type === 'text'
          ? this.responseText
          : type === 'json'
            ? JSON.stringify(this.response)
            : '';
      if (text.includes(FEED_KEY)) emit(parseResponseText(text, 'xhr'));
    } catch {
      /* never break the page */
    }
  }

  proto.open = function (this: XMLHttpRequest, ...args: unknown[]): void {
    try {
      const url = String(args[1] ?? '');
      if (GRAPHQL_URL_RE.test(url) && !tapped.has(this)) {
        tapped.add(this);
        // Registered in open(), so it runs before handlers Instagram attaches afterwards:
        // we see the data before Instagram renders it.
        this.addEventListener('readystatechange', onReadyStateChange);
      }
    } catch {
      /* never break the page */
    }
    return originalOpen.apply(this, args);
  } as typeof proto.open;
}

/** 3. Fallback in case Instagram moves the feed to fetch(). Reads a clone; the page gets the original. */
function tapFetch(emit: (posts: PreloadedPost[]) => void): void {
  const originalFetch = window.fetch;
  window.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    const response = originalFetch.call(this, input, init);
    try {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (GRAPHQL_URL_RE.test(url)) {
        response
          .then((r) => r.clone().text())
          .then((text) => {
            if (text.includes(FEED_KEY)) emit(parseResponseText(text, 'fetch'));
          })
          .catch(() => {
            /* ignore */
          });
      }
    } catch {
      /* never break the page */
    }
    return response;
  } as typeof window.fetch;
}
