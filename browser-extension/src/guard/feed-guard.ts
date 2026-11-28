import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import type { FeedAdapter } from '../adapters';
import type { Classifier } from '../core/classifier';
import type { GuardStatus } from '../core/messages';
import { BLOCK_EVERY_NTH, MIN_POST_HEIGHT, shouldBlock } from '../core/policy';
import type { PostKind, Verdict } from '../core/types';
import { createBlockedCard } from '../overlay/blocked-card';
import { detectSurfaceTheme } from '../overlay/theme';

/** Set to "blocked" on blocked posts; the content-script stylesheet keys the blur off it. */
export const BLOCKED_ATTR = 'data-nutriguard';
/** 1-based position of every counted post. Handy for debugging and live tests. */
export const SEQ_ATTR = 'data-nutriguard-seq';
/** Marks the post's structure (header, text, actions): softened to rough outlines. */
export const BLUR_ATTR = 'data-nutriguard-blur';
/** Marks large images / videos inside a blocked post: fully obscured. */
export const MEDIA_ATTR = 'data-nutriguard-media';
const POSITIONED_ATTR = 'data-nutriguard-positioned';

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
  private readonly overlays = new WeakMap<HTMLElement, HTMLElement>();
  private readonly blocked = new Set<HTMLElement>();
  private scanScheduled = false;

  constructor(
    private readonly adapter: FeedAdapter,
    private readonly classifier: Classifier,
  ) {}

  start(ctx: ContentScriptContext): void {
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
    });
    this.scan();
  }

  status(): GuardStatus {
    return {
      platform: this.adapter.platform,
      kind: this.adapter.pageKind(location),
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

    const signal = this.adapter.extractSignal(post, location);
    const verdict = await this.classifier.classify(signal);
    if (!this.blocked.has(post)) return; // revealed while classifying
    this.entries.set(post, { verdict, kind: signal.kind });
    this.ensureOverlay(post, decision);
  }

  private reveal(post: HTMLElement, decision: Decision): void {
    decision.revealed = true;
    this.unblock(post);
  }

  private unblock(post: HTMLElement): void {
    this.blocked.delete(post);
    this.entries.delete(post);
    this.overlays.get(post)?.remove();
    this.overlays.delete(post);
    post.removeAttribute(BLOCKED_ATTR);
    post.querySelectorAll(`[${BLUR_ATTR}], [${MEDIA_ATTR}]`).forEach((el) => {
      el.removeAttribute(BLUR_ATTR);
      el.removeAttribute(MEDIA_ATTR);
    });
    post.removeEventListener('play', pauseMedia, true);
    if (post.hasAttribute(POSITIONED_ATTR)) {
      post.removeAttribute(POSITIONED_ATTR);
      post.style.position = '';
    }
  }

  private ensureOverlay(post: HTMLElement, decision = this.decisionsByElement.get(post)): void {
    const entry = this.entries.get(post);
    if (!entry || !decision || this.overlays.get(post)?.parentElement === post) return;
    const overlay = createBlockedCard({
      ...entry,
      theme: detectSurfaceTheme(post),
      onReveal: () => this.reveal(post, decision),
    });
    this.overlays.set(post, overlay);
    post.append(overlay);
  }
}

function markBlockedContent(post: HTMLElement): void {
  markBlurTargets(post);
  markMedia(post);
}

/**
 * Marks the post's top-level rendered children for blurring. Wrappers with
 * `display: contents` (LinkedIn uses many) have no box, so `filter` on them does
 * nothing; we descend through them to the first elements that actually render.
 */
function markBlurTargets(root: Element): void {
  for (const child of root.children) {
    if (child.hasAttribute('data-nutriguard-ui')) continue;
    if (getComputedStyle(child).display === 'contents') markBlurTargets(child);
    else if (!child.hasAttribute(BLUR_ATTR)) child.setAttribute(BLUR_ATTR, '');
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
