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

/**
 * Static allowlist mapping downloadable/Ollama registry model ids to their exact Ollama tag.
 * Why: uninstalling a model invokes `ollama rm <tag>` with `shell: false`; deriving the tag
 * exclusively from this hardcoded map ensures no arbitrary renderer string ever reaches Ollama.
 */
export const OLLAMA_MODELS: Readonly<Record<string, string>> = {
  'base-lfm2-350m': 'hf.co/LiquidAI/LFM2-350M-GGUF:Q4_K_M',
  'base-qwen3-0.6b': 'qwen3:0.6b',
  'distil-lfm2-350m-v1': 'nutriguard-lfm2-350m-v1',
  'distil-lfm2-350m-v2': 'nutriguard-lfm2-350m-v2',
  'distil-lfm2-350m-v3': 'nutriguard-lfm2-350m-v3',
  'distil-lfm2-350m-v4': 'nutriguard-lfm2-350m-v4',
  'distil-lfm2-350m-v5': 'nutriguard-lfm2-350m-v5',
  'distil-lfm2-350m-v6': 'nutriguard-lfm2-350m-v6',
  'distil-lfm2-350m-v7': 'nutriguard-lfm2-350m-v7',
  'distil-lfm2-350m-v8': 'nutriguard-lfm2-350m-v8',
  'distil-qwen35-08b-v2': 'nutriguard-qwen35-08b-v2',
  'distil-lfm25-12b-v2': 'nutriguard-lfm25-12b-v2',
  'distil-lfm25-12b-v6': 'nutriguard-lfm25-12b-v6',
  'distil-lfm25-12b-v7': 'nutriguard-lfm25-12b-v7',
  'distil-lfm25-12b-v8': 'nutriguard-lfm25-12b-v8',
  'distil-qwen3-0.6b-v1': 'nutriguard-qwen3-0.6b-v1',
  'distil-lfm2-1.2b-diet': 'nutriguard-lfm2-1.2b-diet',
  'distil-qwen3-0.6b-multisurface': 'nutriguard-qwen3-0.6b-multisurface',
};

export function ollamaModelFor(id: string): string | null {
  return Object.hasOwn(OLLAMA_MODELS, id) ? (OLLAMA_MODELS[id] ?? null) : null;
}

export function isUninstallableModel(id: string): boolean {
  return ollamaModelFor(id) !== null;
}

export function isFineTunedModel(id: string): boolean {
  return describeModel(id).tier === 'distil';
}

/** Our fine-tuned LFM2.5-350M releases: distil-lfm2-350m-v1, -v2, … */
const FINE_TUNED_LINE = /^distil-lfm2-350m-v(\d+)$/;

function fineTunedVersion(id: string): number | null {
  const match = FINE_TUNED_LINE.exec(id);
  return match ? Number(match[1]) : null;
}

const LATEST_VERSION = fineTunedVersion(FINE_TUNED_MODEL_ID) ?? 0;

/** An earlier release of our fine-tuned 350M model, e.g. v2 now that v7 is out. */
export function isOlderFineTunedModel(id: string): boolean {
  const version = fineTunedVersion(id);
  return version !== null && version < LATEST_VERSION;
}

/**
 * The model to run. Whenever our latest fine-tuned model is installed it wins over no pick
 * or an older release of it; any other pick (fast rules, a base model, the 1.2B) stays.
 */
export function preferredModel(saved: string | null, available: readonly string[]): string | null {
  if (!available.includes(FINE_TUNED_MODEL_ID)) return saved;
  return saved === null || isOlderFineTunedModel(saved) ? FINE_TUNED_MODEL_ID : saved;
}

/**
 * What to run when the current model goes away: our latest fine-tuned model, then any other
 * fine-tuned one, then the built-in fast rules, then whatever else is installed.
 */
export function fallbackModel(available: readonly string[]): string | null {
  return (
    available.find((id) => id === FINE_TUNED_MODEL_ID) ??
    available.find((id) => isFineTunedModel(id)) ??
    (available.includes('heuristic-dev') ? 'heuristic-dev' : (available[0] ?? null))
  );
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
