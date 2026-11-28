import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import type { FeedAdapter } from '../adapters';
import type { BlockMode } from '../core/block-mode';
import type { Classifier } from '../core/classifier';
import type { GuardStatus } from '../core/messages';
import { BLOCK_EVERY_NTH, MIN_POST_HEIGHT, shouldBlock } from '../core/policy';
import type { PostKind, Verdict } from '../core/types';
import {
  type BlockedOverlay,
  createBlockedOverlay,
  type OverlayLayout,
} from '../overlay/blocked-card';
import { detectSurfaceTheme } from '../overlay/theme';
import { collapse, expand } from './compact';

/** Set to "blocked" on blocked posts; the content-script stylesheet keys the blur off it. */
export const BLOCKED_ATTR = 'data-nutriguard';
/** 1-based position of every counted post. Handy for debugging and live tests. */
export const SEQ_ATTR = 'data-nutriguard-seq';
/** Marks the post's structure (header, text, actions): softened to rough outlines. */
export const BLUR_ATTR = 'data-nutriguard-blur';
/** Marks large images / videos inside a blocked post: fully obscured. */
export const MEDIA_ATTR = 'data-nutriguard-media';
/** Set on blur targets we made `inert`, so we only undo what we did. */
const INERT_ATTR = 'data-nutriguard-inert';
/** On <html>: "blur" or "destroy". In destroy mode the stylesheet removes blocked posts. */
export const MODE_ATTR = 'data-nutriguard-mode';
/** "strip" or "reel": lets the page stylesheet style blocked posts per layout. */
export const LAYOUT_ATTR = 'data-nutriguard-layout';
const POSITIONED_ATTR = 'data-nutriguard-positioned';
/** Corner radius of the reel pane. Keep in sync with entrypoints/feed.content/style.css. */
const REEL_RADIUS = 18;

/** Images/videos at least this big count as content media; smaller ones (avatars, icons) stay outlines. */
const MEDIA_MIN_WIDTH = 140;
const MEDIA_MIN_HEIGHT = 100;

interface Decision {
  seq: number;
  block: boolean;
  /** User clicked "Show anyway"; survives the post being re-mounted. */
  revealed: boolean;
}

interface BlockedEntry {
  verdict: Verdict;
  kind: PostKind;
  layout: OverlayLayout;
}

/**
 * Owns all DOM enforcement for one tab: counts feed items as they appear, blocks
 * every Nth one, renders the overlay, and keeps overlays alive across SPA re-renders.
 */
export class FeedGuard {
  private seenCount = 0;
  private blockedCount = 0;
  private readonly decisionsByKey = new Map<string, Decision>();
  private readonly decisionsByElement = new WeakMap<HTMLElement, Decision>();
  private readonly entries = new WeakMap<HTMLElement, BlockedEntry>();
  private readonly overlays = new WeakMap<HTMLElement, BlockedOverlay>();
  private readonly blocked = new Set<HTMLElement>();
  private scanScheduled = false;

  constructor(
    private readonly adapter: FeedAdapter,
    private readonly classifier: Classifier,
    private mode: BlockMode,
  ) {}

  start(ctx: ContentScriptContext): void {
    // Set before the first scan so destroy mode never flashes a blocked post.
    document.documentElement.setAttribute(MODE_ATTR, this.mode);
    const observer = new MutationObserver(() => this.scheduleScan());
    observer.observe(document.documentElement, { childList: true, subtree: true });
    // Lazy-loaded posts grow from placeholder height without DOM mutations we can see.
    // Capture phase so we also hear inner scroll containers (LinkedIn doesn't scroll the window).
    ctx.addEventListener(document, 'scroll', () => this.scheduleScan(), {
      capture: true,
      passive: true,
    });
    ctx.onInvalidated(() => {
      observer.disconnect();
      for (const post of [...this.blocked]) this.unblock(post);
      document.querySelectorAll(`[${SEQ_ATTR}]`).forEach((el) => el.removeAttribute(SEQ_ATTR));
      document.documentElement.removeAttribute(MODE_ATTR);
    });
    this.scan();
  }

  /** Switches between blurring and removing blocked posts, live, for posts already blocked. */
  setMode(mode: BlockMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    document.documentElement.setAttribute(MODE_ATTR, mode);
    if (mode !== 'blur') return;

    // Posts blocked while hidden were never measured: collapse them and mark their media
    // now that they're visible again, before the next frame paints them.
    for (const post of this.blocked) {
      const entry = this.entries.get(post);
      if (entry?.layout === 'strip') collapse(post);
      markBlockedContent(post);
      this.ensureOverlay(post);
    }
  }

  status(): GuardStatus {
    return {
      platform: this.adapter.platform,
      kind: this.adapter.pageKind(location),
      mode: this.mode,
      seenCount: this.seenCount,
      blockedCount: this.blockedCount,
      everyNth: BLOCK_EVERY_NTH,
    };
  }

  private scheduleScan(): void {
    if (this.scanScheduled) return;
    this.scanScheduled = true;
    requestAnimationFrame(() => {
      this.scanScheduled = false;
      this.scan();
    });
  }

  private scan(): void {
    for (const post of [...this.blocked]) {
      if (!post.isConnected) {
        this.blocked.delete(post);
        continue;
      }
      // Frameworks re-render children and lazy media loads late: re-mark, restore the overlay.
      markBlockedContent(post);
      this.ensureOverlay(post);
    }

    for (const post of this.adapter.findPosts(document, location)) {
      if (this.decisionsByElement.has(post)) continue;
      if (post.getBoundingClientRect().height < MIN_POST_HEIGHT) continue;

      const decision = this.decide(post);
      this.decisionsByElement.set(post, decision);
      post.setAttribute(SEQ_ATTR, String(decision.seq));
      if (decision.block && !decision.revealed) void this.block(post, decision);
    }
  }

  /** Re-uses the decision for a re-mounted post, otherwise counts it as a new one. */
  private decide(post: HTMLElement): Decision {
    const key = this.adapter.postKey(post);
    const known = key ? this.decisionsByKey.get(key) : undefined;
    if (known) return known;

    const seq = ++this.seenCount;
    const decision: Decision = { seq, block: shouldBlock(seq), revealed: false };
    if (decision.block) this.blockedCount++;
    if (key) this.decisionsByKey.set(key, decision);
    return decision;
  }

  private async block(post: HTMLElement, decision: Decision): Promise<void> {
    // Blur synchronously so nothing flashes while the classifier runs.
    this.blocked.add(post);
    post.setAttribute(BLOCKED_ATTR, 'blocked');
    markBlockedContent(post);
    if (getComputedStyle(post).position === 'static') {
      post.setAttribute(POSITIONED_ATTR, '');
      post.style.position = 'relative';
    }
    post.addEventListener('play', pauseMedia, true);
    post.querySelectorAll('video, audio').forEach((media) => (media as HTMLMediaElement).pause());

    // Reels keep their size and get a rounded frosted pane; feed posts collapse to a strip.
    const layout: OverlayLayout = this.adapter.pageKind(location) === 'reel' ? 'reel' : 'strip';
    post.setAttribute(LAYOUT_ATTR, layout);
    if (layout === 'strip') collapse(post);

    const signal = this.adapter.extractSignal(post, location);
    const verdict = await this.classifier.classify(signal);
    if (!this.blocked.has(post)) return; // revealed while classifying
    this.entries.set(post, { verdict, kind: signal.kind, layout });
    this.ensureOverlay(post, decision);
  }

  private reveal(post: HTMLElement, decision: Decision): void {
    decision.revealed = true;
    this.unblock(post);
  }

  private unblock(post: HTMLElement): void {
    this.blocked.delete(post);
    this.entries.delete(post);
    this.overlays.get(post)?.destroy();
    this.overlays.delete(post);
    expand(post);
    post.removeAttribute(BLOCKED_ATTR);
    post.removeAttribute(LAYOUT_ATTR);
    post.querySelectorAll(`[${BLUR_ATTR}], [${MEDIA_ATTR}]`).forEach((el) => {
      el.removeAttribute(BLUR_ATTR);
      el.removeAttribute(MEDIA_ATTR);
      if (el.hasAttribute(INERT_ATTR)) {
        el.removeAttribute(INERT_ATTR);
        el.removeAttribute('inert');
      }
    });
    post.removeEventListener('play', pauseMedia, true);
    if (post.hasAttribute(POSITIONED_ATTR)) {
      post.removeAttribute(POSITIONED_ATTR);
      post.style.position = '';
    }
  }

  private ensureOverlay(post: HTMLElement, decision = this.decisionsByElement.get(post)): void {
    const entry = this.entries.get(post);
    const existing = this.overlays.get(post);
    if (entry?.layout === 'reel' && existing) alignToMedia(post, existing.host);
    if (!entry || !decision || existing?.host.parentElement === post) return;
    existing?.destroy();
    const overlay = createBlockedOverlay({
      ...entry,
      theme: detectSurfaceTheme(post),
      pointerTarget: post,
      onReveal: () => this.reveal(post, decision),
    });
    this.overlays.set(post, overlay);
    post.append(overlay.host);
    if (entry.layout === 'reel') alignToMedia(post, overlay.host);
  }
}

/**
 * Fits the reel overlay to the post's main video instead of the whole post, with
 * rounded corners (the stylesheet rounds the blurred video to match). Instagram's reel
 * container spans the full viewport width (caption left, buttons right); the glass
 * should only cover the reel itself.
 */
function alignToMedia(post: HTMLElement, host: HTMLElement): void {
  let media: Element | undefined;
  let largest = 0;
  for (const candidate of post.querySelectorAll(`[${MEDIA_ATTR}]`)) {
    const { width, height } = candidate.getBoundingClientRect();
    if (width * height > largest) {
      largest = width * height;
      media = candidate;
    }
  }
  if (!media) return;

  const p = post.getBoundingClientRect();
  const m = media.getBoundingClientRect();
  Object.assign(host.style, {
    inset: 'auto',
    left: `${m.left - p.left}px`,
    top: `${m.top - p.top}px`,
    width: `${m.width}px`,
    height: `${m.height}px`,
    borderRadius: `${REEL_RADIUS}px`,
  });
}

function markBlockedContent(post: HTMLElement): void {
  markBlurTargets(post);
  markMedia(post);
}

/**
 * Marks the post's top-level rendered children for blurring and makes them `inert`:
 * what's blurred can't be clicked, tabbed to or read out by screen readers. Things
 * outside the blocked post (e.g. Instagram's next/previous reel buttons) stay usable.
 * Wrappers with `display: contents` (LinkedIn uses many) have no box, so `filter` on
 * them does nothing; we descend through them to the first elements that actually render.
 */
function markBlurTargets(root: Element): void {
  for (const child of root.children) {
    if (child.hasAttribute('data-nutriguard-ui')) continue;
    if (getComputedStyle(child).display === 'contents') {
      markBlurTargets(child);
      continue;
    }
    if (!child.hasAttribute(BLUR_ATTR)) child.setAttribute(BLUR_ATTR, '');
    if (!child.hasAttribute('inert')) {
      child.setAttribute('inert', '');
      child.setAttribute(INERT_ATTR, '');
    }
  }
}

/** Marks content-sized images and videos for the heavy blur; avatars and icons are left alone. */
function markMedia(post: HTMLElement): void {
  for (const media of post.querySelectorAll('img, video, canvas, picture')) {
    if (media.hasAttribute(MEDIA_ATTR) || media.closest('[data-nutriguard-ui]')) continue;
    const { width, height } = media.getBoundingClientRect();
    if (width >= MEDIA_MIN_WIDTH && height >= MEDIA_MIN_HEIGHT) media.setAttribute(MEDIA_ATTR, '');
  }
}

function pauseMedia(event: Event): void {
  if (event.target instanceof HTMLMediaElement) event.target.pause();
}
