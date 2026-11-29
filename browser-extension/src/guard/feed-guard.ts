import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import type { FeedAdapter } from '../adapters';
import { PreloadIndex, subscribePreloadedPosts } from '../adapters/instagram-preload/client';
import type { PreloadedPost } from '../adapters/instagram-preload/types';
import type { BlockMode } from '../core/block-mode';
import type { Classifier } from '../core/classifier';
import {
  dueFrameMark,
  type FrameProgress,
  isFlagging,
  mergeVerdicts,
  newFrameProgress,
} from '../core/frames';
import type { GuardStatus } from '../core/messages';
import { BLOCK_EVERY_NTH, MIN_POST_HEIGHT, shouldBlock } from '../core/policy';
import type { PostKind, PostSignal, Verdict } from '../core/types';
import {
  type BlockedOverlay,
  createBlockedOverlay,
  type OverlayLayout,
  type OverlayVariant,
} from '../overlay/blocked-card';
import { detectSurfaceTheme } from '../overlay/theme';
import { collapse, expand } from './compact';
import { captureVideoFrame } from './frame-capture';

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
/** Per-verdict enforcement action (e.g. "skip" removes the post even in default blur mode). */
export const ACTION_ATTR = 'data-nutriguard-action';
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
  /** Cached verdict from live SLM mode so re-mounted posts stay blocked without re-querying. */
  verdict?: Verdict;
  kind?: PostKind;
  /** The post is a paid ad; it's blocked for that reason, not by the model. */
  ad?: boolean;
  /** What the model was given for this post; its video frames are classified with it. */
  signal?: PostSignal;
  /** Video frames sampled so far and the worst verdict they gave (live SLM mode only). */
  frames?: FrameProgress;
}

interface BlockedEntry {
  verdict: Verdict;
  kind: PostKind;
  layout: OverlayLayout;
  variant?: OverlayVariant;
}

/** Shown on blocked ads. Not a model verdict, so no flags; the overlay hides the Nutri-Score. */
export const AD_VERDICT: Verdict = Object.freeze({
  action: 'blur',
  flags: [],
  reason: 'Sponsored post. You chose to hide ads.',
  healthScore: 50,
}) as Verdict;

const MAX_PRELOADED_VERDICTS = 300;
const MAX_DECISIONS_BY_KEY = 500;

function baseModelId(model: string | undefined): string {
  return (model ?? '').replace(/:fallback$/, '');
}

function setBounded<V>(map: Map<string, V>, key: string, value: V, limit: number): void {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > limit) {
    const oldest = map.keys().next().value;
    if (!oldest) break;
    map.delete(oldest);
  }
}

function toExtensionSignal(preloaded: PreloadedPost): PostSignal {
  const { signal, media } = preloaded;
  return {
    platform: 'instagram',
    kind: signal.mediaType === 'reel' ? 'reel' : 'post',
    author: signal.author ? `@${signal.author.replace(/^@/, '')}` : null,
    caption: signal.caption,
    altText: signal.altText ? [signal.altText] : [],
    isSponsored: signal.isSponsored,
    isAd: signal.isAd,
    isSuggested: signal.isSuggested,
    isFollowing: signal.isFollowing === true,
    adLinkText: signal.adLinkText,
    audioTitle: signal.audioTitle,
    mediaType: signal.mediaType,
    imageUrl: media[0]?.imageUrl,
    audioUrl: media.find((item) => item.audioUrl && item.hasAudio !== false)?.audioUrl,
  };
}

const SPARSE_ALT_RE = /^(?:photo by|may be an image of|.*profile picture)/i;

function hasMeaningfulSignal(signal: PostSignal): boolean {
  if (signal.imageUrl || signal.audioUrl) return true;
  if (signal.caption.trim().length >= 8) return true;
  if (signal.adLinkText?.trim()) return true;
  const altJoined = signal.altText.join(' ').trim();
  return altJoined.length >= 24 && !SPARSE_ALT_RE.test(altJoined);
}

/**
 * Owns all DOM enforcement for one tab: counts feed items as they appear, classifies
 * them via the local Distil Labs SLM when online (using Instagram preload tap + local
 * image vision when available, or falling back to demo mode every Nth item when
 * offline), renders the glass overlay or removes posts in destroy mode, and keeps
 * overlays alive across SPA re-renders.
 */
export class FeedGuard {
  private seenCount = 0;
  private blockedCount = 0;
  private adsBlocked = 0;
  private engine: 'slm' | 'demo' = 'demo';
  /** The bridge can read video frames (it has local OCR): sample Reels while they play. */
  private framesEnabled = false;
  private modelName: string | undefined;
  private configVersion: number | undefined;
  /** Incremented whenever the active diet/model resets so stale in-flight verdicts are ignored. */
  private slmGeneration = 0;
  private invalidated = false;
  private rafId: number | null = null;
  private ready = false;
  private readonly preloadIndex = new PreloadIndex();
  private readonly preloadedVerdicts = new Map<string, Verdict>();
  private readonly preclassifyQueue: PreloadedPost[] = [];
  private preclassifyRunning = false;
  private readonly decisionsByKey = new Map<string, Decision>();
  private decisionsByElement = new WeakMap<HTMLElement, Decision>();
  private readonly entries = new WeakMap<HTMLElement, BlockedEntry>();
  private readonly overlays = new WeakMap<HTMLElement, BlockedOverlay>();
  private readonly blocked = new Set<HTMLElement>();
  /**
   * Media are measured when a post is blocked, but images and videos often load (and grow)
   * later. Re-measure a blocked post whenever it resizes so late media still get the full blur.
   */
  private readonly resizeWatch =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver((entries) => {
          for (const { target } of entries) {
            if (!target.isConnected) {
              this.resizeWatch?.unobserve(target);
              continue;
            }
            if (this.blocked.has(target as HTMLElement) && this.mode === 'blur') {
              markMedia(target as HTMLElement);
            }
          }
        });
  private scanScheduled = false;

  constructor(
    private readonly adapter: FeedAdapter,
    private readonly classifier: Classifier,
    private mode: BlockMode,
    private blockAds = true,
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
    if (this.adapter.platform === 'instagram') {
      // `timeupdate` doesn't bubble, but one capturing listener hears every video (~4×/s while
      // one plays). The handler only looks up the post; it captures at most every 15 s per video.
      ctx.addEventListener(document, 'timeupdate', (event) => this.onTimeUpdate(event), {
        capture: true,
        passive: true,
      });
    }

    const stopPreload =
      this.adapter.platform === 'instagram'
        ? subscribePreloadedPosts((posts) => {
            for (const post of posts) {
              this.preloadIndex.add(post);
              if (this.engine === 'slm') this.enqueuePreclassify(post);
            }
          })
        : null;

    let pollTimer: ReturnType<typeof setInterval> | null = null;
    ctx.onInvalidated(() => {
      this.invalidated = true;
      this.slmGeneration++;
      if (pollTimer !== null) clearInterval(pollTimer);
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.scanScheduled = false;
      observer.disconnect();
      this.resizeWatch?.disconnect();
      stopPreload?.();
      for (const post of [...this.blocked]) this.unblock(post);
      document.querySelectorAll(`[${SEQ_ATTR}]`).forEach((el) => el.removeAttribute(SEQ_ATTR));
      document.documentElement.removeAttribute(MODE_ATTR);
    });

    const applyHealth = (health: {
      online: boolean;
      model?: string;
      configVersion?: number;
      frames?: boolean;
    }) => {
      if (this.invalidated) return;
      const wasReady = this.ready;
      this.ready = true;
      this.framesEnabled = health.online && health.frames === true;
      if (health.online) {
        const changed =
          this.engine !== 'slm' ||
          baseModelId(this.modelName) !== baseModelId(health.model) ||
          (health.configVersion !== undefined && this.configVersion !== health.configVersion);
        this.engine = 'slm';
        this.modelName = health.model;
        this.configVersion = health.configVersion;
        if (changed) {
          this.resetForLiveSlm();
          this.preloadedVerdicts.clear();
          for (const post of this.preloadIndex.all()) this.enqueuePreclassify(post);
          this.scan();
        } else if (!wasReady) {
          this.scan();
        }
        return;
      }
      if (!wasReady) {
        this.scan();
      }
    };

    if (this.classifier.checkHealth) {
      const checkHealth = this.classifier.checkHealth.bind(this.classifier);
      void checkHealth()
        .catch(() => ({ online: false as const }))
        .then((health) => {
          if (this.invalidated) return;
          applyHealth(health);
          // Re-sync live if Desktop App updates filter diet or switches models.
          pollTimer = setInterval(() => {
            if (this.invalidated) return;
            void checkHealth()
              .catch(() => ({ online: false as const }))
              .then(applyHealth);
          }, 3_000);
        });
    } else {
      this.ready = true;
      this.scan();
    }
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

  /** Turns ad blocking on or off, live: blocks ads already on the page or brings them back. */
  setBlockAds(on: boolean): void {
    if (on === this.blockAds) return;
    this.blockAds = on;
    if (on) {
      this.scheduleScan();
      return;
    }
    const adDecisions = new Set(
      [...this.decisionsByKey.values()].filter((decision) => decision.ad && decision.block),
    );
    for (const post of [...this.blocked]) {
      const decision = this.decisionsByElement.get(post);
      if (decision?.ad) {
        adDecisions.add(decision);
        this.unblock(post);
      }
    }
    for (const decision of adDecisions) {
      if (!decision.block) continue;
      decision.block = false;
      this.blockedCount--;
      this.adsBlocked--;
    }
  }

  status(): GuardStatus {
    return {
      platform: this.adapter.platform,
      kind: this.adapter.pageKind(location),
      mode: this.mode,
      blockAds: this.blockAds,
      adsBlocked: this.adsBlocked,
      seenCount: this.seenCount,
      blockedCount: this.blockedCount,
      everyNth: BLOCK_EVERY_NTH,
      engine: this.engine,
      modelName: this.modelName,
    };
  }

  private resetForLiveSlm(): void {
    this.slmGeneration++;
    for (const post of [...this.blocked]) this.unblock(post);
    this.decisionsByKey.clear();
    this.decisionsByElement = new WeakMap();
    this.preclassifyQueue.length = 0;
    this.seenCount = 0;
    this.blockedCount = 0;
    this.adsBlocked = 0;
  }

  private enqueuePreclassify(post: PreloadedPost): void {
    const id = post.signal.id;
    if (this.preloadedVerdicts.has(id)) return;
    if (this.preclassifyQueue.some((p) => p.signal.id === id)) return;
    this.preclassifyQueue.push(post);
    if (!this.preclassifyRunning) void this.drainPreclassifyQueue();
  }

  /** Serializes background pre-classification so we don't stampede the single local GPU lock. */
  private async drainPreclassifyQueue(): Promise<void> {
    this.preclassifyRunning = true;
    try {
      while (this.preclassifyQueue.length > 0 && this.engine === 'slm' && !this.invalidated) {
        const next = this.preclassifyQueue.shift();
        if (!next || this.preloadedVerdicts.has(next.signal.id)) continue;
        const signal = toExtensionSignal(next);
        if (!signal.caption && signal.altText.length === 0 && !signal.imageUrl && !signal.audioUrl)
          continue;
        const generation = this.slmGeneration;
        const verdict = await this.classifier.classify(signal);
        // Ignore verdicts computed under a previous diet/model generation or after invalidation.
        if (this.invalidated || generation !== this.slmGeneration) continue;
        // No real answer: leave it for a later try when the post is on screen.
        if (verdict.unavailable) continue;
        setBounded(this.preloadedVerdicts, next.signal.id, verdict, MAX_PRELOADED_VERDICTS);
        this.scheduleScan();
      }
    } catch {
      // Classifier failures are handled gracefully per post.
    } finally {
      this.preclassifyRunning = false;
    }
  }

  private scheduleScan(): void {
    if (this.invalidated || this.scanScheduled) return;
    this.scanScheduled = true;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.scanScheduled = false;
      if (!this.invalidated) this.scan();
    });
  }

  private scan(): void {
    if (!this.ready) return;

    for (const post of [...this.blocked]) {
      if (!post.isConnected) {
        // The site unmounted it (feed virtualization). Stop observing it so the ResizeObserver
        // doesn't keep the detached card and its overlay alive. Its attributes stay, so it is
        // still blurred if the site mounts the same node again.
        this.blocked.delete(post);
        this.resizeWatch?.unobserve(post);
        continue;
      }
      // Frameworks re-render children and lazy media loads late: re-mark, restore the overlay.
      markBlockedContent(post);
      this.ensureOverlay(post);
    }

    for (const post of this.adapter.findPosts(document, location)) {
      const known = this.decisionsByElement.get(post);
      if (known) {
        // Media added to a blocked post after it was blocked get the full blur too.
        if (this.blocked.has(post) && this.mode === 'blur') markMedia(post);
        // Ad labels and call-to-action links can render after the post was first counted.
        if (this.blockAds && !known.block && !known.revealed && this.isAdPost(post)) {
          this.blockAsAd(post, known);
        }
        continue;
      }
      if (post.getBoundingClientRect().height < MIN_POST_HEIGHT) continue;

      // Ads are blocked by rule, before (and instead of) asking the model.
      if (this.blockAds && this.isAdPost(post)) {
        this.blockNewAd(post);
        continue;
      }

      if (this.engine === 'slm') {
        this.inspectWithSlm(post);
        continue;
      }

      const decision = this.decideDemo(post);
      this.decisionsByElement.set(post, decision);
      post.setAttribute(SEQ_ATTR, String(decision.seq));
      if (decision.block && !decision.revealed) void this.block(post, decision);
    }
  }

  private isAdPost(post: HTMLElement): boolean {
    if (this.adapter.isAd(post)) return true;
    if (this.adapter.platform !== 'instagram') return false;
    // Instagram's own feed data says which posts are ads, before the label renders.
    return this.preloadIndex.findForArticle(post)?.signal.isAd === true;
  }

  /** Counts and blocks an ad seen for the first time, or restores a re-mounted one. */
  private blockNewAd(post: HTMLElement): void {
    const key = this.adapter.postKey(post);
    const known = key ? this.decisionsByKey.get(key) : undefined;
    if (known) {
      this.decisionsByElement.set(post, known);
      post.setAttribute(SEQ_ATTR, String(known.seq));
      if (known.revealed) return;
      if (known.block) {
        this.applyBlockedVisual(post, known, known.verdict ?? AD_VERDICT, known.kind ?? 'post');
      } else {
        this.blockAsAd(post, known);
      }
      return;
    }
    const decision: Decision = { seq: ++this.seenCount, block: false, revealed: false };
    this.decisionsByElement.set(post, decision);
    if (key) setBounded(this.decisionsByKey, key, decision, MAX_DECISIONS_BY_KEY);
    post.setAttribute(SEQ_ATTR, String(decision.seq));
    this.blockAsAd(post, decision);
  }

  private blockAsAd(post: HTMLElement, decision: Decision): void {
    const kind: PostKind = this.adapter.pageKind(location);
    decision.ad = true;
    decision.block = true;
    decision.verdict = AD_VERDICT;
    decision.kind = kind;
    this.blockedCount++;
    this.adsBlocked++;
    this.applyBlockedVisual(post, decision, AD_VERDICT, kind);
  }

  /** Re-uses the decision for a re-mounted post, otherwise counts it as a new one (demo mode). */
  private decideDemo(post: HTMLElement): Decision {
    const key = this.adapter.postKey(post);
    const known = key ? this.decisionsByKey.get(key) : undefined;
    if (known) return known;

    const seq = ++this.seenCount;
    const decision: Decision = { seq, block: shouldBlock(seq), revealed: false };
    if (decision.block) this.blockedCount++;
    if (key) setBounded(this.decisionsByKey, key, decision, MAX_DECISIONS_BY_KEY);
    return decision;
  }

  /** Classifies a post via the live local Distil Labs SLM (preferring preloaded IG data + vision). */
  private inspectWithSlm(post: HTMLElement): void {
    const preloaded =
      this.adapter.platform === 'instagram' ? this.preloadIndex.findForArticle(post) : null;
    const key = preloaded?.signal.id ?? this.adapter.postKey(post);
    const known = key ? this.decisionsByKey.get(key) : undefined;
    if (known) {
      this.decisionsByElement.set(post, known);
      post.setAttribute(SEQ_ATTR, String(known.seq));
      if (known.block && !known.revealed && known.verdict && known.kind) {
        this.applyBlockedVisual(post, known, known.verdict, known.kind);
      }
      return;
    }

    const signal = preloaded
      ? toExtensionSignal(preloaded)
      : this.adapter.extractSignal(post, location);
    // Do not permanently mark skeleton/unhydrated DOM nodes as seen — wait for caption or media.
    if (!preloaded && !hasMeaningfulSignal(signal)) return;

    const seq = ++this.seenCount;
    const decision: Decision = { seq, block: false, revealed: false, signal };
    this.decisionsByElement.set(post, decision);
    if (key) setBounded(this.decisionsByKey, key, decision, MAX_DECISIONS_BY_KEY);
    post.setAttribute(SEQ_ATTR, String(seq));

    // Instant 0ms path: verdict already computed during Instagram preload window.
    const precomputed = preloaded ? this.preloadedVerdicts.get(preloaded.signal.id) : undefined;
    if (precomputed) {
      this.applyVerdictDecision(post, decision, precomputed, signal.kind);
      return;
    }

    const generation = this.slmGeneration;
    const clearPending = () => {
      if (this.decisionsByElement.get(post) === decision) {
        this.decisionsByElement.delete(post);
      }
      if (key && this.decisionsByKey.get(key) === decision) {
        this.decisionsByKey.delete(key);
      }
      post.removeAttribute(SEQ_ATTR);
    };
    void this.classifier
      .classify(signal)
      .then((verdict) => {
        // Drop stale responses if a diet/model switch occurred while this request was in flight.
        if (this.invalidated || generation !== this.slmGeneration) return;
        if (verdict.unavailable) {
          clearPending();
          return;
        }
        if (preloaded) {
          setBounded(this.preloadedVerdicts, preloaded.signal.id, verdict, MAX_PRELOADED_VERDICTS);
        }
        this.applyVerdictDecision(post, decision, verdict, signal.kind);
      })
      .catch(() => {
        if (!this.invalidated && generation === this.slmGeneration) clearPending();
      });
  }

  private applyVerdictDecision(
    post: HTMLElement,
    decision: Decision,
    verdict: Verdict,
    kind: PostKind,
  ): void {
    if (!post.isConnected || decision.revealed) return;
    // Live mode never blocks on the demo stand-in: the post stays visible, unjudged.
    if (verdict.unavailable) return;
    // A frame of the video may already have been read while the post itself was classified.
    const merged = mergeVerdicts(verdict, decision.frames?.verdict) ?? verdict;
    decision.verdict = merged;
    decision.kind = kind;
    if (isFlagging(merged)) {
      decision.block = true;
      this.blockedCount++;
      this.applyBlockedVisual(post, decision, merged, kind);
    }
  }

  /**
   * Samples the frame a playing Reel shows: shortly after it starts, then every 15 s
   * (core/frames.ts). Each frame is read by the local bridge and can only make the post's
   * verdict worse. Revealed ("Show anyway"), blocked and ad posts are left alone.
   */
  private onTimeUpdate(event: Event): void {
    const video = event.target;
    if (!(video instanceof HTMLVideoElement) || video.paused) return;
    if (!this.framesEnabled || this.engine !== 'slm' || this.invalidated) return;
    if (!this.classifier.classifyFrame) return;
    const post = video.closest<HTMLElement>(`[${SEQ_ATTR}]`);
    const decision = post ? this.decisionsByElement.get(post) : undefined;
    if (!post || !decision?.signal || decision.revealed || decision.block || decision.ad) return;
    const frames = (decision.frames ??= newFrameProgress());
    if (frames.busy || frames.disabled) return;
    const due = dueFrameMark(video.currentTime, video.duration, frames.done);
    if (!due) return;
    // Small preview / avatar videos aren't the post's content.
    if (video.clientWidth < MEDIA_MIN_WIDTH || video.clientHeight < MEDIA_MIN_HEIGHT) return;
    void this.sampleFrame(post, decision, frames, video, due);
  }

  private async sampleFrame(
    post: HTMLElement,
    decision: Decision,
    frames: FrameProgress,
    video: HTMLVideoElement,
    due: { mark: number; skipped: number[] },
  ): Promise<void> {
    const signal = decision.signal;
    if (!signal || !this.classifier.classifyFrame) return;
    frames.busy = true;
    const generation = this.slmGeneration;
    try {
      const timeSec = video.currentTime;
      const capture = await captureVideoFrame(video);
      if ('error' in capture) {
        // Not ready: the next timeupdate tries again. Blocked: this video can't be read.
        if (capture.error === 'blocked') frames.disabled = true;
        return;
      }
      for (const mark of due.skipped) frames.done.add(mark);
      frames.done.add(due.mark);
      const verdict = await this.classifier.classifyFrame(signal, {
        timeSec,
        image: capture.image,
      });
      if (this.invalidated || generation !== this.slmGeneration) return;
      if (!verdict || verdict.unavailable) return;
      frames.verdict = mergeVerdicts(frames.verdict, verdict);
      this.applyFrameVerdict(post, decision);
    } catch {
      // A failed frame never affects the post; the next mark tries again.
    } finally {
      frames.busy = false;
    }
  }

  /** Blocks a post whose video frame turned out worse than its caption, while it plays. */
  private applyFrameVerdict(post: HTMLElement, decision: Decision): void {
    // The post's own verdict is still on its way: applyVerdictDecision merges the frames in.
    if (!decision.verdict || decision.block || decision.revealed) return;
    const merged = mergeVerdicts(decision.verdict, decision.frames?.verdict);
    if (!merged) return;
    decision.verdict = merged;
    if (!isFlagging(merged)) return;
    decision.block = true;
    this.blockedCount++;
    if (post.isConnected && this.decisionsByElement.get(post) === decision) {
      this.applyBlockedVisual(post, decision, merged, decision.kind ?? 'reel');
    }
  }

  private applyBlockedVisual(
    post: HTMLElement,
    decision: Decision,
    verdict: Verdict,
    kind: PostKind,
  ): void {
    this.blocked.add(post);
    post.setAttribute(BLOCKED_ATTR, 'blocked');
    if (verdict.action === 'skip') {
      post.setAttribute(ACTION_ATTR, 'skip');
    } else {
      post.removeAttribute(ACTION_ATTR);
    }
    markBlockedContent(post);
    if (getComputedStyle(post).position === 'static') {
      post.setAttribute(POSITIONED_ATTR, '');
      post.style.position = 'relative';
    }
    post.addEventListener('play', pauseMedia, true);
    post.addEventListener('load', remarkMedia, true);
    post.addEventListener('loadedmetadata', remarkMedia, true);
    this.resizeWatch?.observe(post);
    post.querySelectorAll('video, audio').forEach((media) => (media as HTMLMediaElement).pause());

    const layout: OverlayLayout = this.adapter.pageKind(location) === 'reel' ? 'reel' : 'strip';
    post.setAttribute(LAYOUT_ATTR, layout);
    if (layout === 'strip' && this.mode === 'blur') collapse(post);

    this.entries.set(post, { verdict, kind, layout, variant: decision.ad ? 'ad' : 'content' });
    this.ensureOverlay(post, decision);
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
    post.addEventListener('load', remarkMedia, true);
    post.addEventListener('loadedmetadata', remarkMedia, true);
    this.resizeWatch?.observe(post);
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
    // We kept the video paused while it was blocked, but the site's player still thinks it's
    // playing: without this, the first click on the video only "pauses" it and it takes a
    // second click to start. The "Show anyway" click lets browsers play it with sound.
    playMainVideo(post);
  }

  private unblock(post: HTMLElement): void {
    this.blocked.delete(post);
    this.entries.delete(post);
    this.overlays.get(post)?.destroy();
    this.overlays.delete(post);
    expand(post);
    post.removeAttribute(BLOCKED_ATTR);
    post.removeAttribute(ACTION_ATTR);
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
    post.removeEventListener('load', remarkMedia, true);
    post.removeEventListener('loadedmetadata', remarkMedia, true);
    this.resizeWatch?.unobserve(post);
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

/** An image or video inside a blocked post finished loading: it may be content-sized now. */
function remarkMedia(event: Event): void {
  const post = event.currentTarget;
  if (post instanceof HTMLElement && post.hasAttribute(BLOCKED_ATTR)) markMedia(post);
}

function pauseMedia(event: Event): void {
  if (event.target instanceof HTMLMediaElement) event.target.pause();
}

/** Starts the post's largest video (a post can also hold small preview or avatar videos). */
export function playMainVideo(post: ParentNode): void {
  let main = post.querySelector('video');
  let largest = 0;
  for (const video of post.querySelectorAll('video')) {
    const { width, height } = video.getBoundingClientRect();
    if (width * height > largest) {
      largest = width * height;
      main = video;
    }
  }
  // play() rejects if the browser still refuses (e.g. the video has no source yet): nothing to do.
  if (main?.paused) main.play().catch(() => undefined);
}
