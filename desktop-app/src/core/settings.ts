import type {
  ContentFlag,
  CustomTopic,
  NutriGrade,
  DietPresetId,
  EnforceAction,
  UserDietProfile,
} from '../../../shared/contracts.ts';
import { DIET_PRESETS } from '../../../shared/policy.ts';
import { DEFAULT_BRIDGE_URL, parseBridgeUrl } from './bridge-url.ts';
import {
  FILTER_CATEGORIES,
  PRESET_OPTIONS,
  type PresetId,
  type Sensitivity,
  toAppAction,
} from './categories.ts';
import { MODEL_ID_PATTERN } from './models.ts';

export const SETTINGS_VERSION = 1;
export const MAX_TOPICS = 30;
export const MAX_TOPIC_CHARS = 40;

/**
 * The user's filters, in the shape the bridge takes (PUT /admin/diet and POST /classify
 * `diet`). Trusted accounts are gone: "people I follow" replaced them, so
 * `allowlistedAuthors` is always empty.
 */
export type AppDiet = UserDietProfile &
  Required<Pick<UserDietProfile, 'alwaysShowFollowing' | 'customTopics' | 'maxGrade'>>;

/** Nutri-Score grades, best to worst. */
export const NUTRI_GRADES: readonly NutriGrade[] = ['A', 'B', 'C', 'D', 'E'];
export type TopicAction = CustomTopic['action'];

export interface ModelSettings {
  /** Loopback origin of the local model bridge (ml/.../serve_local.py). */
  bridgeUrl: string;
  /** Model the user picked; re-applied whenever the bridge (re)starts. null = bridge default. */
  modelId: string | null;
}

export interface AppSettings {
  version: typeof SETTINGS_VERSION;
  /** Same shape the bridge takes in POST /classify `diet`. */
  diet: AppDiet;
  model: ModelSettings;
}

/** What the renderer may change in one call; the main process merges and re-validates. */
export interface SettingsPatch {
  diet?: AppDiet;
  model?: Partial<ModelSettings>;
}

const ACTIONS = new Set<EnforceAction>(['allow', 'warn', 'blur', 'skip']);
const TOPIC_ACTIONS = new Set<TopicAction>(['blur', 'skip']);
/** Same rule as the bridge (policy_engine.normalize_topic): "cat", "climate change", "k-pop". */
const TOPIC_PATTERN = /^[\p{L}\p{N}](?:[\p{L}\p{N}_ '’-]*[\p{L}\p{N}])?$/u;

export function defaultSettings(): AppSettings {
  return {
    version: SETTINGS_VERSION,
    diet: presetDiet('balanced'),
    model: { bridgeUrl: DEFAULT_BRIDGE_URL, modelId: null },
  };
}

/** A shared preset's rules as the app offers them ("warn" becomes "blur"). */
function presetRules(id: PresetId): UserDietProfile['rules'] {
  const rules = { ...DIET_PRESETS[id].rules };
  for (const flag of Object.keys(rules) as ContentFlag[]) rules[flag] = toAppAction(rules[flag]);
  return rules;
}

function presetDiet(id: PresetId, keep?: AppDiet): AppDiet {
  const preset = DIET_PRESETS[id];
  return {
    preset: id,
    rules: presetRules(id),
    minSeverityToEnforce: preset.minSeverityToEnforce,
    allowlistedAuthors: [],
    // Strict mode is owned by the 2FA lock, never switched on by picking a preset.
    strictModeLocked: keep?.strictModeLocked ?? false,
    // A preset is about the categories; your own choices below them stay.
    alwaysShowFollowing: keep?.alwaysShowFollowing ?? true,
    maxGrade: keep?.maxGrade ?? 'E',
    customTopics: (keep?.customTopics ?? []).map((topic) => ({ ...topic })),
  };
}

/** The preset whose rules and sensitivity match exactly, otherwise "custom". */
export function detectPreset(
  rules: UserDietProfile['rules'],
  minSeverity: Sensitivity,
): DietPresetId {
  for (const { id } of PRESET_OPTIONS) {
    if (DIET_PRESETS[id].minSeverityToEnforce !== minSeverity) continue;
    const expected = presetRules(id);
    if (FILTER_CATEGORIES.every(({ flag }) => expected[flag] === toAppAction(rules[flag]))) {
      return id;
    }
  }
  return 'custom';
}

export function applyPreset(diet: AppDiet, id: PresetId): AppDiet {
  return presetDiet(id, diet);
}

export function setRule(diet: AppDiet, flag: ContentFlag, action: EnforceAction): AppDiet {
  if (flag === 'benign') return diet;
  const rules = { ...diet.rules, [flag]: toAppAction(action) };
  return { ...diet, rules, preset: detectPreset(rules, diet.minSeverityToEnforce) };
}

export function setSensitivity(diet: AppDiet, level: Sensitivity): AppDiet {
  return { ...diet, minSeverityToEnforce: level, preset: detectPreset(diet.rules, level) };
}

export function setAlwaysShowFollowing(diet: AppDiet, on: boolean): AppDiet {
  return { ...diet, alwaysShowFollowing: on };
}

/** "C": show posts graded A–C, blur D and E. "E": show everything. */
export function setMaxGrade(diet: AppDiet, grade: NutriGrade): AppDiet {
  return { ...diet, maxGrade: grade };
}

/** " #Climate  Change " → "climate change"; null if it isn't a plain word or phrase. */
export function normalizeTopic(raw: string): string | null {
  const term = raw.trim().replace(/^#+/, '').toLowerCase().split(/\s+/).filter(Boolean).join(' ');
  return term.length <= MAX_TOPIC_CHARS && TOPIC_PATTERN.test(term) ? term : null;
}

export type TopicResult = { ok: true; diet: AppDiet } | { ok: false; error: string };

export function addTopic(diet: AppDiet, raw: string, action: TopicAction = 'blur'): TopicResult {
  const term = normalizeTopic(raw);
  if (!term) {
    return {
      ok: false,
      error: `Use a word or short phrase (letters and digits, up to ${MAX_TOPIC_CHARS}).`,
    };
  }
  if (diet.customTopics.some((topic) => topic.term === term)) {
    return { ok: false, error: `“${term}” is already on your list.` };
  }
  if (diet.customTopics.length >= MAX_TOPICS) {
    return { ok: false, error: `You can add up to ${MAX_TOPICS} topics.` };
  }
  return { ok: true, diet: { ...diet, customTopics: [...diet.customTopics, { term, action }] } };
}

export function setTopicAction(diet: AppDiet, term: string, action: TopicAction): AppDiet {
  return {
    ...diet,
    customTopics: diet.customTopics.map((topic) =>
      topic.term === term ? { term, action } : topic,
    ),
  };
}

export function removeTopic(diet: AppDiet, term: string): AppDiet {
  return { ...diet, customTopics: diet.customTopics.filter((topic) => topic.term !== term) };
}

// ---- Validation -------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeDiet(raw: unknown, fallback: AppDiet): AppDiet {
  if (!isRecord(raw)) return fallback;

  const rules = { ...fallback.rules };
  if (isRecord(raw.rules)) {
    for (const { flag } of FILTER_CATEGORIES) {
      const action = raw.rules[flag];
      if (typeof action === 'string' && ACTIONS.has(action as EnforceAction)) {
        rules[flag] = toAppAction(action as EnforceAction); // older settings may hold "warn"
      }
    }
  }
  rules.benign = 'allow';

  const minSeverity: Sensitivity =
    raw.minSeverityToEnforce === 1 ||
    raw.minSeverityToEnforce === 2 ||
    raw.minSeverityToEnforce === 3
      ? raw.minSeverityToEnforce
      : fallback.minSeverityToEnforce;

  const topics: CustomTopic[] = [];
  const terms = new Set<string>();
  for (const entry of Array.isArray(raw.customTopics) ? raw.customTopics : fallback.customTopics) {
    if (topics.length >= MAX_TOPICS) break;
    const term =
      isRecord(entry) && typeof entry.term === 'string' ? normalizeTopic(entry.term) : null;
    if (!term || terms.has(term)) continue;
    terms.add(term);
    const action =
      isRecord(entry) && TOPIC_ACTIONS.has(entry.action as TopicAction)
        ? (entry.action as TopicAction)
        : 'blur';
    topics.push({ term, action });
  }

  return {
    // Derived, so a stale or tampered preset id can't disagree with the rules.
    preset: detectPreset(rules, minSeverity),
    rules,
    minSeverityToEnforce: minSeverity,
    // Trusted accounts were replaced by "people I follow"; older saved lists are dropped.
    allowlistedAuthors: [],
    strictModeLocked:
      typeof raw.strictModeLocked === 'boolean' ? raw.strictModeLocked : fallback.strictModeLocked,
    alwaysShowFollowing:
      typeof raw.alwaysShowFollowing === 'boolean'
        ? raw.alwaysShowFollowing
        : fallback.alwaysShowFollowing,
    customTopics: topics,
    maxGrade: NUTRI_GRADES.includes(raw.maxGrade as NutriGrade)
      ? (raw.maxGrade as NutriGrade)
      : fallback.maxGrade,
  };
}

function normalizeModel(raw: unknown, fallback: ModelSettings): ModelSettings {
  if (!isRecord(raw)) return fallback;
  const bridgeUrl =
    typeof raw.bridgeUrl === 'string' ? parseBridgeUrl(raw.bridgeUrl) : fallback.bridgeUrl;
  const modelId =
    raw.modelId === null
      ? null
      : typeof raw.modelId === 'string' && MODEL_ID_PATTERN.test(raw.modelId)
        ? raw.modelId
        : fallback.modelId;
  return { bridgeUrl: bridgeUrl ?? fallback.bridgeUrl, modelId };
}

/** Turns anything (a settings file, a renderer message) into valid settings. Never throws. */
export function normalizeSettings(
  raw: unknown,
  base: AppSettings = defaultSettings(),
): AppSettings {
  if (!isRecord(raw)) return base;
  return {
    version: SETTINGS_VERSION,
    diet: normalizeDiet(raw.diet, base.diet),
    model: normalizeModel(raw.model, base.model),
  };
}

/**
 * Applies a renderer patch on top of the current settings. Strict mode can't be changed
 * this way: switching it off will need the 2FA unlock, not a settings write.
 */
export function mergeSettings(current: AppSettings, patch: unknown): AppSettings {
  if (!isRecord(patch)) return current;
  const next = normalizeSettings(
    {
      diet: patch.diet ?? current.diet,
      model: isRecord(patch.model) ? { ...current.model, ...patch.model } : current.model,
    },
    current,
  );
  next.diet.strictModeLocked = current.diet.strictModeLocked;
  return next;
}
