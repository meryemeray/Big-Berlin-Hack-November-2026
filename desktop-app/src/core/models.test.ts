import { describe, expect, it } from 'vitest';
import { describeModel, MODEL_ID_PATTERN } from './models.ts';

describe('describeModel', () => {
  it('names the registry models', () => {
    expect(describeModel('heuristic-dev')).toMatchObject({
      tier: 'heuristic',
      label: 'Fast rules (no model)',
    });
    expect(describeModel('base-lfm2-350m')).toMatchObject({ tier: 'base', label: 'LFM2 350M' });
    expect(describeModel('base-qwen3-0.6b')).toMatchObject({ tier: 'base', label: 'Qwen3 0.6B' });
    expect(describeModel('distil-lfm2-1.2b-diet')).toMatchObject({
      tier: 'distil',
      tierLabel: 'Fine-tuned',
      label: 'LFM2 1.2B · custom diets',
    });
    expect(describeModel('distil-qwen3-0.6b-multisurface').label).toBe(
      'Qwen3 0.6B · multi-surface',
    );
  });

  it('falls back to the raw id for unknown models', () => {
    expect(describeModel('my-model')).toMatchObject({ tier: 'other', label: 'my-model' });
  });

  it('only accepts plain model ids', () => {
    expect(MODEL_ID_PATTERN.test('distil-lfm2-350m-v1')).toBe(true);
    expect(MODEL_ID_PATTERN.test('hf.co:model')).toBe(true);
    expect(MODEL_ID_PATTERN.test('../x')).toBe(false);
    expect(MODEL_ID_PATTERN.test('')).toBe(false);
  });
});
