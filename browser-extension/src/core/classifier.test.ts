import { describe, expect, it } from 'vitest';
import {
  createBridgeClassifier,
  MOCK_VERDICT,
  mockClassifier,
  parseSlmVerdict,
} from './classifier';
import { clampScore, gradeBand, gradeFromHealth, healthBand, verdictGrade } from './rules';
import type { PostSignal, Verdict } from './types';

const post: PostSignal = {
  platform: 'instagram',
  kind: 'post',
  author: 'someone',
  caption: 'Guaranteed 10x returns, DM me',
  altText: [],
};

const emptyReel: PostSignal = {
  platform: 'instagram',
  kind: 'reel',
  author: null,
  caption: '',
  altText: [],
};

const linkedinPost: PostSignal = { ...post, platform: 'linkedin', author: 'Person' };

describe('mockClassifier', () => {
  it('returns the same verdict for every post and reel on every platform', async () => {
    for (const signal of [post, emptyReel, linkedinPost]) {
      expect(await mockClassifier.classify(signal)).toEqual(MOCK_VERDICT);
    }
  });

  it('returns a copy that callers can mutate safely', async () => {
    const verdict = await mockClassifier.classify(post);
    verdict.flags.push('outrage_bait');
    expect(MOCK_VERDICT.flags).toEqual(['dark_pattern_urgency']);
  });
});

describe('parseSlmVerdict', () => {
  it('converts Distil Labs severity into healthScore and filters unknown flags', () => {
    const parsed = parseSlmVerdict({
      action: 'skip',
      severity: 94,
      flags: ['scam_fomo', 'not_a_real_flag'],
      reason: 'Promises unrealistic overnight trading profits',
    });
    expect(parsed).toEqual({
      action: 'skip',
      flags: ['scam_fomo'],
      reason: 'Promises unrealistic overnight trading profits',
      healthScore: 6,
    });
  });

  it('prefers explicit healthScore when provided by the local bridge', () => {
    const parsed = parseSlmVerdict({
      action: 'blur',
      severity: 80,
      healthScore: 22,
      flags: ['outrage_bait'],
      reason: 'Manufactured anger framing',
    });
    expect(parsed?.healthScore).toBe(22);
  });

  it('rejects payloads with invalid or missing actions', () => {
    expect(parseSlmVerdict(null)).toBeNull();
    expect(parseSlmVerdict({ action: 'delete', flags: [] })).toBeNull();
  });

  it('ignores prototype keys in flags and supports 0-3 severity fallback', () => {
    const parsed = parseSlmVerdict({
      action: 'blur',
      severity: 3,
      flags: ['constructor', 'toString', 'scam_fomo'],
      reason: 'High severity scam',
    });
    expect(parsed).toEqual({
      action: 'blur',
      flags: ['scam_fomo'],
      reason: 'High severity scam',
      healthScore: 10,
    });
  });

  it('extracts optional Nutri-Score grade A-E and ignores invalid grades', () => {
    const withTopGrade = parseSlmVerdict({
      action: 'blur',
      grade: 'E',
      healthScore: 14,
      flags: ['political_outrage_bait'],
      reason: 'Inflammatory outrage framing',
    });
    expect(withTopGrade).toEqual({
      action: 'blur',
      grade: 'E',
      flags: ['outrage_bait'],
      reason: 'Inflammatory outrage framing',
      healthScore: 14,
    });

    const withNestedGrade = parseSlmVerdict({
      action: 'warn',
      verdict: { grade: 'C' },
      healthScore: 58,
      flags: ['dark_pattern_urgency'],
      reason: 'Artificial countdown',
    });
    expect(withNestedGrade?.grade).toBe('C');

    const withInvalidGrade = parseSlmVerdict({
      action: 'blur',
      grade: 'Z',
      healthScore: 30,
      flags: ['scam_fomo'],
      reason: 'Scam lure',
    });
    expect(withInvalidGrade?.grade).toBeUndefined();
    expect('grade' in (withInvalidGrade ?? {})).toBe(false);
  });
});

describe('createBridgeClassifier', () => {
  it('returns live SLM verdict when the local bridge succeeds', async () => {
    const liveVerdict: Verdict = {
      action: 'skip',
      flags: ['scam_fomo'],
      reason: 'Crypto bot scam',
      healthScore: 6,
    };
    const classifier = createBridgeClassifier({
      health: async () => ({ online: true, model: 'Qwen3.5-0.8B-LoRA (mps)' }),
      classify: async () => ({ ok: true, verdict: liveVerdict }),
    });

    expect(await classifier.checkHealth?.()).toEqual({
      online: true,
      model: 'Qwen3.5-0.8B-LoRA (mps)',
    });
    expect(await classifier.classify(post)).toEqual(liveVerdict);
  });

  it('falls back to MOCK_VERDICT when the local bridge is offline', async () => {
    const classifier = createBridgeClassifier({
      health: async () => {
        throw new Error('ECONNREFUSED');
      },
      classify: async () => ({ ok: false }),
    });

    expect(await classifier.checkHealth?.()).toEqual({ online: false });
    expect(await classifier.classify(post)).toEqual({ ...MOCK_VERDICT, unavailable: true });
  });

  describe('classifyFrame', () => {
    const frame = { timeSec: 15, image: 'data:image/jpeg;base64,AAAA' };
    const frameVerdict: Verdict = {
      action: 'skip',
      flags: ['scam_fomo'],
      reason: 'Crypto lure in the video.',
      healthScore: 10,
    };
    const base = {
      health: async () => ({ online: true }),
      classify: async () => ({ ok: false as const }),
    };

    it("returns the frame's verdict, or null when the frame had nothing to read", async () => {
      const sent: unknown[] = [];
      const classifier = createBridgeClassifier({
        ...base,
        classifyFrame: async (signal, f) => {
          sent.push([signal, f]);
          return { ok: true, verdict: f.timeSec === 15 ? frameVerdict : null };
        },
      });
      expect(await classifier.classifyFrame?.(post, frame)).toEqual(frameVerdict);
      expect(await classifier.classifyFrame?.(post, { ...frame, timeSec: 30 })).toBeNull();
      expect(sent[0]).toEqual([post, frame]);
    });

    it('never makes up a verdict when the bridge fails (no demo stand-in for frames)', async () => {
      const failing = createBridgeClassifier({
        ...base,
        classifyFrame: async () => ({ ok: false }),
      });
      const throwing = createBridgeClassifier({
        ...base,
        classifyFrame: async () => {
          throw new Error('ECONNREFUSED');
        },
      });
      const without = createBridgeClassifier(base);
      expect(await failing.classifyFrame?.(post, frame)).toBeNull();
      expect(await throwing.classifyFrame?.(post, frame)).toBeNull();
      expect(await without.classifyFrame?.(post, frame)).toBeNull();
    });
  });
});

describe('health bands', () => {
  it.each([
    [0, 'poor'],
    [33, 'poor'],
    [34, 'fair'],
    [66, 'fair'],
    [67, 'good'],
    [100, 'good'],
  ] as const)('score %i is %s', (score, band) => {
    expect(healthBand(score)).toBe(band);
  });

  it('clamps out-of-range scores', () => {
    expect(clampScore(-5)).toBe(0);
    expect(clampScore(140)).toBe(100);
    expect(clampScore(Number.NaN)).toBe(0);
  });
});

describe('Nutri-Score grades', () => {
  it('turns a health score into the grade the bridge would give', () => {
    // The nutriscore-v2 bridge scores A 94, B 82, C 49–58, D 23–32, E 5–14.
    for (const [score, grade] of [
      [94, 'A'],
      [82, 'B'],
      [58, 'C'],
      [49, 'C'],
      [44, 'C'],
      [32, 'D'],
      [23, 'D'],
      [14, 'E'],
      [0, 'E'],
      [Number.NaN, 'E'],
    ] as const) {
      expect(gradeFromHealth(score), String(score)).toBe(grade);
    }
  });

  it('prefers the grade the model gave', () => {
    expect(verdictGrade({ grade: 'B', healthScore: 10 })).toBe('B');
    expect(verdictGrade({ healthScore: 10 })).toBe('E');
  });

  it('colours A–B good, C fair, D–E poor', () => {
    expect(['A', 'B', 'C', 'D', 'E'].map((g) => gradeBand(g as 'A'))).toEqual([
      'good',
      'good',
      'fair',
      'poor',
      'poor',
    ]);
  });
});
