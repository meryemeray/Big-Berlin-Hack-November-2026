import { describe, expect, it } from 'vitest';
import {
  describeModel,
  FINE_TUNED_MODEL_ID,
  isFineTunedModel,
  isOlderFineTunedModel,
  isUninstallableModel,
  MODEL_ID_PATTERN,
  ollamaModelFor,
  preferredModel,
} from './models.ts';

describe('describeModel', () => {
  it('names the registry models', () => {
    expect(describeModel('heuristic-dev')).toMatchObject({
      tier: 'heuristic',
      label: 'Fast rules (no model)',
    });
    expect(describeModel('base-lfm2-350m')).toMatchObject({ tier: 'base', label: 'LFM2 350M' });
    expect(describeModel('distil-lfm2-350m-v1')).toMatchObject({
      tier: 'distil',
      label: 'LFM2.5 350M',
    });
    expect(describeModel('base-qwen3-0.6b')).toMatchObject({ tier: 'base', label: 'Qwen3 0.6B' });
    expect(describeModel('distil-lfm2-1.2b-diet')).toMatchObject({
      tier: 'distil',
      tierLabel: 'Fine-tuned',
      label: 'LFM2 1.2B · custom diets',
    });
    expect(describeModel('distil-qwen3-0.6b-multisurface').label).toBe(
      'Qwen3 0.6B · multi-surface',
    );
    expect(describeModel('distil-lfm2-350m-v2')).toMatchObject({
      tier: 'distil',
      label: 'LFM2.5 350M · v2',
    });
    expect(describeModel('distil-qwen35-08b-v2')).toMatchObject({
      tier: 'distil',
      label: 'Qwen3.5 0.8B · v2',
    });
    expect(describeModel('distil-lfm25-12b-v2')).toMatchObject({
      tier: 'distil',
      label: 'LFM2.5 1.2B · v2',
    });
    expect(describeModel('distil-lfm2-350m-v7')).toMatchObject({
      tier: 'distil',
      label: 'LFM2.5 350M · v7',
    });
    expect(describeModel('distil-lfm25-12b-v7')).toMatchObject({
      tier: 'distil',
      label: 'LFM2.5 1.2B · v7',
    });
    expect(describeModel('distil-lfm2-350m-v8')).toMatchObject({
      tier: 'distil',
      label: 'LFM2.5 350M · v8',
    });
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

describe('the fine-tuned Qwen3.5 model', () => {
  it('is named and tagged as fine-tuned', () => {
    expect(describeModel('Qwen3.5-0.8B-LoRA (offline+vision)')).toMatchObject({
      tier: 'distil',
      tierLabel: 'Fine-tuned',
      label: 'Qwen3.5 0.8B · vision',
    });
    expect(describeModel('Qwen3.5-0.8B-LoRA (offline)').label).toBe('Qwen3.5 0.8B');
  });

  it('distinguishes fine-tuned models from heuristic rules and untuned base models', () => {
    expect(isFineTunedModel(FINE_TUNED_MODEL_ID)).toBe(true);
    expect(isFineTunedModel('Qwen3.5-0.8B-LoRA (offline+vision)')).toBe(true);
    expect(isFineTunedModel('heuristic-dev')).toBe(false);
    expect(isFineTunedModel('base-lfm2-350m')).toBe(false);
    expect(isFineTunedModel('my-custom-model')).toBe(false);
  });
});

describe('the latest fine-tuned model', () => {
  const installed = ['heuristic-dev', 'distil-lfm2-350m-v2', FINE_TUNED_MODEL_ID];

  it('knows which releases it replaces', () => {
    expect(isOlderFineTunedModel('distil-lfm2-350m-v1')).toBe(true);
    expect(isOlderFineTunedModel('distil-lfm2-350m-v2')).toBe(true);
    expect(isOlderFineTunedModel(FINE_TUNED_MODEL_ID)).toBe(false);
    expect(isOlderFineTunedModel('distil-lfm2-350m-v8')).toBe(false);
    expect(isOlderFineTunedModel('distil-lfm25-12b-v6')).toBe(false);
    expect(isOlderFineTunedModel('heuristic-dev')).toBe(false);
  });

  it('is used whenever it is installed, over no pick or an older release', () => {
    expect(preferredModel(null, installed)).toBe(FINE_TUNED_MODEL_ID);
    expect(preferredModel('distil-lfm2-350m-v2', installed)).toBe(FINE_TUNED_MODEL_ID);
  });

  it('leaves other picks alone', () => {
    expect(preferredModel('heuristic-dev', installed)).toBe('heuristic-dev');
    expect(preferredModel('distil-lfm25-12b-v7', installed)).toBe('distil-lfm25-12b-v7');
  });

  it('falls back to your pick until it is installed', () => {
    const older = ['heuristic-dev', 'distil-lfm2-350m-v2'];
    expect(preferredModel('distil-lfm2-350m-v2', older)).toBe('distil-lfm2-350m-v2');
    expect(preferredModel(null, older)).toBeNull();
  });

  it('allowlists only known Ollama-backed models for uninstall', () => {
    expect(isUninstallableModel(FINE_TUNED_MODEL_ID)).toBe(true);
    expect(ollamaModelFor(FINE_TUNED_MODEL_ID)).toBe('nutriguard-lfm2-350m-v7');
    expect(ollamaModelFor('distil-lfm25-12b-v7')).toBe('nutriguard-lfm25-12b-v7');
    expect(isUninstallableModel('heuristic-dev')).toBe(false);
    expect(isUninstallableModel('__proto__')).toBe(false);
    expect(ollamaModelFor('../evil')).toBeNull();
  });
});
