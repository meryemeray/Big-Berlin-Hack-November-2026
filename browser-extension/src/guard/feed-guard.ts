import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import type { FeedAdapter } from '../adapters';
import type { Classifier } from '../core/classifier';
import type { GuardStatus } from '../core/messages';
import { BLOCK_EVERY_NTH, MIN_POST_HEIGHT, shouldBlock } from '../core/policy';
import type { PostKind, Verdict } from '../core/types';
import { createBlockedCard } from '../overlay/blocked-card';

/** Set to "blocked" on blocked posts; the content-script stylesheet keys the blur off it. */
export const BLOCKED_ATTR = 'data-nutriguard';
/** 1-based position of every counted post. Handy for debugging and live tests. */
export const SEQ_ATTR = 'data-nutriguard-seq';
/** Marks the elements inside a blocked post that the stylesheet blurs. */
export const BLUR_ATTR = 'data-nutriguard-blur';
const POSITIONED_ATTR = 'data-nutriguard-positioned';

interface Decision {
  seq: number;
  block: boolean;
  /** User clicked "Show anyway"; survives the post being re-mounted. */
  revealed: boolean;
  /** Cached verdict from live SLM mode so re-mounted posts stay blocked without re-querying. */
  verdict?: Verdict;
  kind?: PostKind;
}

interface BlockedEntry {
  verdict: Verdict;
  kind: PostKind;
}

/**
 * Owns all DOM enforcement for one tab: counts feed items as they appear, classifies
 * them via the local Distil Labs SLM when online (or falls back to demo mode every Nth
 * item when offline), renders the overlay, and keeps overlays alive across SPA re-renders.
 */
export class FeedGuard {
  private seenCount = 0;
  private blockedCount = 0;
  private mode: 'slm' | 'demo' = 'demo';
  private modelName: string | undefined;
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

    if (this.classifier.checkHealth) {
      void this.classifier.checkHealth().then((health) => {
        if (health.online) {
          this.mode = 'slm';
          this.modelName = health.model;
          this.resetForLiveSlm();
        }
        this.scan();
      });
    } else {
      this.scan();
    }
  }

  status(): GuardStatus {
    return {
      platform: this.adapter.platform,
      kind: this.adapter.pageKind(location),
      seenCount: this.seenCount,
      blockedCount: this.blockedCount,
      everyNth: BLOCK_EVERY_NTH,
      mode: this.mode,
      modelName: this.modelName,
    };
  }

  private resetForLiveSlm(): void {
    for (const post of [...this.blocked]) this.unblock(post);
    this.decisionsByKey.clear();
    this.seenCount = 0;
    this.blockedCount = 0;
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
      // Frameworks may re-render children: re-mark blur targets and put the overlay back.
      markBlurTargets(post);
      this.ensureOverlay(post);
    }

    for (const post of this.adapter.findPosts(document, location)) {
      if (this.decisionsByElement.has(post)) continue;
      if (post.getBoundingClientRect().height < MIN_POST_HEIGHT) continue;

      if (this.mode === 'slm') {
        this.inspectWithSlm(post);
        continue;
      }

      const decision = this.decideDemo(post);
      this.decisionsByElement.set(post, decision);
      post.setAttribute(SEQ_ATTR, String(decision.seq));
      if (decision.block && !decision.revealed) void this.block(post, decision);
    }
  }

  /** Re-uses the decision for a re-mounted post, otherwise counts it as a new one (demo mode). */
  private decideDemo(post: HTMLElement): Decision {
    const key = this.adapter.postKey(post);
    const known = key ? this.decisionsByKey.get(key) : undefined;
    if (known) return known;

    const seq = ++this.seenCount;
    const decision: Decision = { seq, block: shouldBlock(seq), revealed: false };
    if (decision.block) this.blockedCount++;
    if (key) this.decisionsByKey.set(key, decision);
    return decision;
  }

  /** Classifies a post via the live local Distil Labs SLM and blocks if flagged blur/skip. */
  private inspectWithSlm(post: HTMLElement): void {
    const key = this.adapter.postKey(post);
    const known = key ? this.decisionsByKey.get(key) : undefined;
    if (known) {
      this.decisionsByElement.set(post, known);
      post.setAttribute(SEQ_ATTR, String(known.seq));
      if (known.block && !known.revealed && known.verdict && known.kind) {
        this.applyBlockedVisual(post, known, known.verdict, known.kind);
      }
      return;
    }

    const seq = ++this.seenCount;
    const decision: Decision = { seq, block: false, revealed: false };
    this.decisionsByElement.set(post, decision);
    if (key) this.decisionsByKey.set(key, decision);
    post.setAttribute(SEQ_ATTR, String(seq));

    const signal = this.adapter.extractSignal(post, location);
    if (!signal.caption && signal.altText.length === 0) return;

    void this.classifier.classify(signal).then((verdict) => {
      if (!post.isConnected || decision.revealed) return;
      decision.verdict = verdict;
      decision.kind = signal.kind;
      if (verdict.action === 'blur' || verdict.action === 'skip') {
        decision.block = true;
        this.blockedCount++;
        this.applyBlockedVisual(post, decision, verdict, signal.kind);
      }
    });
  }

  private applyBlockedVisual(
    post: HTMLElement,
    decision: Decision,
    verdict: Verdict,
    kind: PostKind,
  ): void {
    this.blocked.add(post);
    post.setAttribute(BLOCKED_ATTR, 'blocked');
    markBlurTargets(post);
    if (getComputedStyle(post).position === 'static') {
      post.setAttribute(POSITIONED_ATTR, '');
      post.style.position = 'relative';
    }
    post.addEventListener('play', pauseMedia, true);
    post.querySelectorAll('video, audio').forEach((media) => (media as HTMLMediaElement).pause());
    this.entries.set(post, { verdict, kind });
    this.ensureOverlay(post, decision);
  }

  private async block(post: HTMLElement, decision: Decision): Promise<void> {
    // Blur synchronously so nothing flashes while the classifier runs.
    this.blocked.add(post);
    post.setAttribute(BLOCKED_ATTR, 'blocked');
    markBlurTargets(post);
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
    post.querySelectorAll(`[${BLUR_ATTR}]`).forEach((el) => el.removeAttribute(BLUR_ATTR));
    post.removeEventListener('play', pauseMedia, true);
    if (post.hasAttribute(POSITIONED_ATTR)) {
      post.removeAttribute(POSITIONED_ATTR);
      post.style.position = '';
    }
  }

  private ensureOverlay(post: HTMLElement, decision = this.decisionsByElement.get(post)): void {
    const entry = this.entries.get(post);
    if (!entry || !decision || this.overlays.get(post)?.parentElement === post) return;
    const overlay = createBlockedCard({ ...entry, onReveal: () => this.reveal(post, decision) });
    this.overlays.set(post, overlay);
    post.append(overlay);
  }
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

function pauseMedia(event: Event): void {
  if (event.target instanceof HTMLMediaElement) event.target.pause();
}
