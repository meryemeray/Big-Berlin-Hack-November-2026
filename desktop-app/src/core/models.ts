export type ModelTier = 'heuristic' | 'base' | 'distil' | 'other';

export interface ModelInfo {
  id: string;
  tier: ModelTier;
  tierLabel: string;
  label: string;
}

const TIER_LABELS: Record<ModelTier, string> = {
  heuristic: 'Built-in',
  base: 'Base model',
  distil: 'Fine-tuned',
  other: 'Custom',
};

/** Matches the bridge's registry ids (ml/experiments/nutriscore-v2/models/registry.yaml). */
const FAMILY_LABELS: [RegExp, string][] = [
  [/qwen3\.?5/i, 'Qwen3.5 0.8B'],
  // The fine-tuned 350M runs are on LFM2.5 (Distil Labs SLMs, see nutriscore-v2/run-log.md).
  [/lfm2\.?5-1\.?2b/i, 'LFM2.5 1.2B'],
  [/distil-lfm2-350m|lfm2\.5/i, 'LFM2.5 350M'],
  [/lfm2-1\.2b/i, 'LFM2 1.2B'],
  [/lfm2/i, 'LFM2 350M'],
  [/qwen3/i, 'Qwen3 0.6B'],
];

/** Registry id of our official fine-tuned LFM2.5-350M model. */
export const FINE_TUNED_MODEL_ID = 'distil-lfm2-350m-v7';

/** Model ids the bridge accepts in POST /admin/model. */
export const MODEL_ID_PATTERN = /^[\w.:-]{1,128}$/;

export function isFineTunedModel(id: string): boolean {
  return describeModel(id).tier === 'distil';
}

export function describeModel(id: string): ModelInfo {
  const tier: ModelTier = id.startsWith('heuristic')
    ? 'heuristic'
    : id.startsWith('base-')
      ? 'base'
      : id.startsWith('distil-') || /lora/i.test(id)
        ? 'distil'
        : 'other';

  let label = id;
  if (tier === 'heuristic') {
    label = 'Fast rules (no model)';
  } else {
    const family = FAMILY_LABELS.find(([pattern]) => pattern.test(id))?.[1];
    if (family) {
      const versionMatch = /-v([2-9]|\d{2,})$/i.exec(id);
      const variant = /diet/i.test(id)
        ? ' · custom diets'
        : /multisurface/i.test(id)
          ? ' · multi-surface'
          : /vision/i.test(id)
            ? ' · vision'
            : versionMatch
              ? ` · v${versionMatch[1]}`
              : '';
      label = `${family}${variant}`;
    }
  }
  return { id, tier, tierLabel: TIER_LABELS[tier], label };
}
