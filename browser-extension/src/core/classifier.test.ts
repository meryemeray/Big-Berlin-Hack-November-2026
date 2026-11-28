import { describe, expect, it } from 'vitest';
import { MOCK_VERDICT, mockClassifier } from './classifier';
import { clampScore, healthBand } from './rules';
import type { PostSignal } from './types';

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
