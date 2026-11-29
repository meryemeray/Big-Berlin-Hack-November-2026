import { describe, expect, it } from 'vitest';
import {
  dueFrameMark,
  FIRST_FRAME_SEC,
  FRAME_INTERVAL_SEC,
  frameMarks,
  isFlagging,
  MAX_FRAMES_PER_VIDEO,
  mergeVerdicts,
} from './frames';
import type { Verdict } from './types';

const allow: Verdict = {
  action: 'allow',
  flags: [],
  reason: 'Looks fine.',
  healthScore: 92,
  grade: 'A',
};
const scam: Verdict = {
  action: 'skip',
  flags: ['scam_fomo'],
  reason: 'Crypto lure in the video.',
  healthScore: 10,
  grade: 'E',
};
const urgency: Verdict = {
  action: 'warn',
  flags: ['dark_pattern_urgency'],
  reason: 'Fake countdown.',
  healthScore: 49,
  grade: 'C',
};
const outrage: Verdict = {
  action: 'blur',
  flags: ['outrage_bait'],
  reason: 'Rage bait.',
  healthScore: 30,
  grade: 'D',
};

/** Plays a video from 0 to `until` in timeupdate-sized steps; returns the marks captured. */
function play(durationSec: number, until: number, done = new Set<number>(), step = 0.25) {
  const taken: number[] = [];
  for (let t = 0; t <= until; t += step) {
    const due = dueFrameMark(t, durationSec, done);
    if (!due) continue;
    due.skipped.forEach((m) => done.add(m));
    done.add(due.mark);
    taken.push(due.mark);
  }
  return taken;
}

describe('frameMarks', () => {
  it('takes a first frame early, then one every 15 s', () => {
    expect(frameMarks(50)).toEqual([FIRST_FRAME_SEC, 15, 30, 45]);
    expect(FRAME_INTERVAL_SEC).toBe(15);
  });

  it('covers Reels shorter than 15 s with the first frame only', () => {
    expect(frameMarks(9)).toEqual([1]);
    expect(frameMarks(15)).toEqual([1]); // 15 s is the loop point, never shown as a frame
    expect(frameMarks(15.5)).toEqual([1, 15]);
  });

  it('takes the first frame from the middle of very short clips', () => {
    expect(frameMarks(0.8)).toEqual([0.4]);
  });

  it('is capped for long videos', () => {
    const marks = frameMarks(600);
    expect(marks).toHaveLength(MAX_FRAMES_PER_VIDEO);
    expect(marks.at(-1)).toBe((MAX_FRAMES_PER_VIDEO - 1) * 15);
  });

  it('uses the cap when the length is unknown (live streams, no metadata yet)', () => {
    for (const unknown of [NaN, Infinity, 0, -1]) {
      expect(frameMarks(unknown)).toHaveLength(MAX_FRAMES_PER_VIDEO);
    }
  });
});

describe('dueFrameMark', () => {
  it('captures each mark once as playback crosses it', () => {
    expect(play(50, 50)).toEqual([1, 15, 30, 45]);
  });

  it('never samples a looping Reel twice', () => {
    const done = new Set<number>();
    expect(play(20, 20, done)).toEqual([1, 15]);
    expect(play(20, 20, done)).toEqual([]); // second loop
  });

  it('stops at the cap however long the video plays', () => {
    expect(play(300, 300, new Set(), 1)).toHaveLength(MAX_FRAMES_PER_VIDEO);
  });

  it('nothing is due before the first frame', () => {
    expect(dueFrameMark(0.5, 30, new Set())).toBeNull();
    expect(dueFrameMark(NaN, 30, new Set())).toBeNull();
    expect(dueFrameMark(-3, 30, new Set())).toBeNull();
  });

  it('a seek far ahead takes the frame on screen and skips the ones never shown', () => {
    expect(dueFrameMark(47, 60, new Set([1]))).toEqual({ mark: 45, skipped: [15, 30] });
  });

  it('a mark that failed to capture is still due on the next tick', () => {
    const done = new Set([1]);
    expect(dueFrameMark(15.1, 60, done)?.mark).toBe(15);
    expect(dueFrameMark(15.4, 60, done)?.mark).toBe(15);
  });

  it('seeking back does not re-take a mark', () => {
    const done = new Set([1, 15, 30]);
    expect(dueFrameMark(16, 60, done)).toBeNull();
  });
});

describe('isFlagging', () => {
  it('blocks blur and skip, and warn only with a flag', () => {
    expect(isFlagging(allow)).toBe(false);
    expect(isFlagging(scam)).toBe(true);
    expect(isFlagging(outrage)).toBe(true);
    expect(isFlagging(urgency)).toBe(true);
    expect(isFlagging({ ...urgency, flags: [] })).toBe(false);
  });
});

describe('mergeVerdicts', () => {
  it('the worst verdict wins, whichever side it is on', () => {
    for (const [a, b] of [
      [allow, scam],
      [scam, allow],
    ] as const) {
      const merged = mergeVerdicts(a, b);
      expect(merged?.action).toBe('skip');
      expect(merged?.reason).toBe(scam.reason);
      expect(merged?.flags).toEqual(['scam_fomo']);
      expect(merged?.healthScore).toBe(10);
      expect(merged?.grade).toBe('E');
    }
  });

  it('ranks actions skip > blur > warn > allow and keeps every flag, worst first', () => {
    const merged = mergeVerdicts(mergeVerdicts(urgency, outrage), scam);
    expect(merged?.action).toBe('skip');
    expect(merged?.flags).toEqual(['scam_fomo', 'outrage_bait', 'dark_pattern_urgency']);
    expect(mergeVerdicts(urgency, outrage)?.action).toBe('blur');
  });

  it('on the same action the lower health score wins', () => {
    const milder: Verdict = { ...outrage, healthScore: 40, reason: 'Milder.' };
    expect(mergeVerdicts(milder, outrage)?.reason).toBe(outrage.reason);
    expect(mergeVerdicts(outrage, milder)?.reason).toBe(outrage.reason);
  });

  it('a clean frame never softens a flagged post', () => {
    expect(mergeVerdicts(scam, allow)).toMatchObject({ action: 'skip', healthScore: 10 });
  });

  it('takes the worst grade, deriving one from the health score when missing', () => {
    const noGrade: Verdict = { action: 'allow', flags: [], reason: 'ok', healthScore: 20 };
    expect(mergeVerdicts(allow, noGrade)?.grade).toBe('D');
  });

  it('handles a missing side and never lets the demo stand-in win', () => {
    const standIn: Verdict = { ...scam, unavailable: true };
    expect(mergeVerdicts(undefined, outrage)).toBe(outrage);
    expect(mergeVerdicts(outrage, undefined)).toBe(outrage);
    expect(mergeVerdicts(allow, standIn)).toBe(allow);
    expect(mergeVerdicts(standIn, allow)).toBe(allow);
    expect(mergeVerdicts(undefined, undefined)).toBeUndefined();
  });

  it('does not mutate its inputs', () => {
    const a = structuredClone(urgency);
    const b = structuredClone(scam);
    mergeVerdicts(a, b);
    expect(a).toEqual(urgency);
    expect(b).toEqual(scam);
  });
});
