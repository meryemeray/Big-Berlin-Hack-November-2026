import { NUTRI_GRADES, verdictGrade } from './rules';
import type { GuardAction, Verdict } from './types';

/**
 * Reel frame sampling: while a video plays we grab a frame shortly after it starts, then at
 * 15 s, 30 s, 45 s… and the local bridge reads the text burned into each one. Pure logic only;
 * the DOM capture lives in guard/frame-capture.ts.
 */

/** Seconds between frames after the first one. */
export const FRAME_INTERVAL_SEC = 15;
/** The first frame, early enough to cover Reels shorter than one interval. */
export const FIRST_FRAME_SEC = 1;
/** At most this many frames per video (first + 15 s … 105 s): long videos stop being sampled. */
export const MAX_FRAMES_PER_VIDEO = 8;
/** Long side of the JPEG we send. Enough for OCR on burned-in captions, ~30–120 KB. */
export const FRAME_MAX_SIDE_PX = 768;
export const FRAME_JPEG_QUALITY = 0.72;

/** Playback positions (seconds) to take a frame at, for a video of `durationSec` (NaN/∞ = unknown). */
export function frameMarks(durationSec: number): number[] {
  const known = Number.isFinite(durationSec) && durationSec > 0;
  // A 0.8 s clip still gets its frame, from the middle.
  const first = known ? Math.min(FIRST_FRAME_SEC, durationSec / 2) : FIRST_FRAME_SEC;
  const marks = [first];
  for (let t = FRAME_INTERVAL_SEC; marks.length < MAX_FRAMES_PER_VIDEO; t += FRAME_INTERVAL_SEC) {
    // A mark in the last fraction of a second may never be played before the loop restarts.
    if (known && t > durationSec - 0.25) break;
    marks.push(t);
  }
  return marks;
}

/**
 * The mark to capture now, or null. A mark is due once playback reaches it; if the viewer seeks
 * past several, only the latest is taken (the frame on screen) and the skipped ones count as done,
 * since they were never shown. `done` holds marks already taken or skipped for this video, so a
 * looping Reel, or one scrolled back to, is never sampled twice.
 */
export function dueFrameMark(
  currentTimeSec: number,
  durationSec: number,
  done: ReadonlySet<number>,
): { mark: number; skipped: number[] } | null {
  if (!Number.isFinite(currentTimeSec) || currentTimeSec < 0) return null;
  const reached = frameMarks(durationSec).filter((m) => m <= currentTimeSec && !done.has(m));
  const mark = reached.pop();
  return mark === undefined ? null : { mark, skipped: reached };
}

const ACTION_RANK: Record<GuardAction, number> = { allow: 0, warn: 1, blur: 2, skip: 3 };

/** Whether a verdict blocks the post (same rule the feed guard has always used). */
export function isFlagging(verdict: Verdict): boolean {
  return (
    verdict.action === 'blur' ||
    verdict.action === 'skip' ||
    (verdict.action === 'warn' && verdict.flags.length > 0)
  );
}

/** Positive when `a` is worse than `b`: stronger action, then lower health score. */
function compareSeverity(a: Verdict, b: Verdict): number {
  const byAction = ACTION_RANK[a.action] - ACTION_RANK[b.action];
  if (byAction !== 0) return byAction;
  const flagging = Number(isFlagging(a)) - Number(isFlagging(b));
  if (flagging !== 0) return flagging;
  return b.healthScore - a.healthScore;
}

/**
 * One verdict for a post from its own verdict and its frames' verdicts: the worst one wins
 * (action, reason), flags are combined (worst first), and the score and grade are the worst seen.
 * Either side may be missing; an `unavailable` stand-in never wins over a real verdict.
 */
export function mergeVerdicts(a: Verdict | undefined, b: Verdict | undefined): Verdict | undefined {
  if (!a || a.unavailable) return b && !b.unavailable ? b : (a ?? b);
  if (!b || b.unavailable) return a;
  const [worst, other] = compareSeverity(b, a) > 0 ? [b, a] : [a, b];
  const grades = [verdictGrade(worst), verdictGrade(other)];
  const grade = NUTRI_GRADES[Math.max(...grades.map((g) => NUTRI_GRADES.indexOf(g)))];
  return {
    action: worst.action,
    flags: [...new Set([...worst.flags, ...other.flags])],
    reason: worst.reason,
    healthScore: Math.min(worst.healthScore, other.healthScore),
    ...(grade ? { grade } : {}),
  };
}

/** Frame sampling progress for one post, kept with its decision so re-mounts don't start over. */
export interface FrameProgress {
  /** Marks taken or skipped (seconds). */
  done: Set<number>;
  /** Worst verdict any frame produced so far. */
  verdict?: Verdict;
  /** A frame is being captured or classified; the next one waits. */
  busy: boolean;
  /** Capture failed for good on this video (e.g. the browser refused to read its pixels). */
  disabled?: boolean;
}

export function newFrameProgress(): FrameProgress {
  return { done: new Set(), busy: false };
}
