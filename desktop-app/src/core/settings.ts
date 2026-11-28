import type {
  ContentFlag,
  DietPresetId,
  EnforceAction,
  UserDietProfile,
} from '../../../shared/contracts.ts';
import { DIET_PRESETS, normalizeAuthor } from '../../../shared/policy.ts';
import { DEFAULT_BRIDGE_URL, parseBridgeUrl } from './bridge-url.ts';
import { FILTER_CATEGORIES, type PresetId, type Sensitivity } from './categories.ts';
import { MODEL_ID_PATTERN } from './models.ts';

export const SETTINGS_VERSION = 1;
export const MAX_TRUSTED_ACCOUNTS = 200;

export interface ModelSettings {
  /** Loopback origin of the local model bridge (ml/.../serve_local.py). */
  bridgeUrl: string;
  /** Model the user picked; re-applied whenever the bridge (re)starts. null = bridge default. */
  modelId: string | null;
}

export interface AppSettings {
  version: typeof SETTINGS_VERSION;
  /** Same shape the bridge takes in POST /classify `diet`. */
  diet: UserDietProfile;
  model: ModelSettings;
}

/** What the renderer may change in one call; the main process merges and re-validates. */
export interface SettingsPatch {
  diet?: UserDietProfile;
  model?: Partial<ModelSettings>;
}

const ACTIONS = new Set<EnforceAction>(['allow', 'warn', 'blur', 'skip']);
/** Instagram handles and LinkedIn display names (letters, digits, spaces, . _ ' -). */
const ACCOUNT_PATTERN = /^[\p{L}\p{N}._' -]{1,80}$/u;

export function defaultSettings(): AppSettings {
  return {
    version: SETTINGS_VERSION,
    diet: presetDiet('balanced'),
    model: { bridgeUrl: DEFAULT_BRIDGE_URL, modelId: null },
  };
}

function presetDiet(id: PresetId, keep?: UserDietProfile): UserDietProfile {
  const preset = DIET_PRESETS[id];
  return {
    preset: id,
    rules: { ...preset.rules },
    minSeverityToEnforce: preset.minSeverityToEnforce,
    allowlistedAuthors: [...(keep?.allowlistedAuthors ?? [])],
    // Strict mode is owned by the 2FA lock, never switched on by picking a preset.
    strictModeLocked: keep?.strictModeLocked ?? false,
  };
}

/** The preset whose rules and sensitivity match exactly, otherwise "custom". */
export function detectPreset(
  rules: UserDietProfile['rules'],
  minSeverity: Sensitivity,
): DietPresetId {
  for (const [id, preset] of Object.entries(DIET_PRESETS)) {
    if (preset.minSeverityToEnforce !== minSeverity) continue;
    const same = FILTER_CATEGORIES.every(({ flag }) => preset.rules[flag] === rules[flag]);
    if (same) return id as PresetId;
  }
  return 'custom';
}

export function applyPreset(diet: UserDietProfile, id: PresetId): UserDietProfile {
  return presetDiet(id, diet);
}

export function setRule(
  diet: UserDietProfile,
  flag: ContentFlag,
  action: EnforceAction,
): UserDietProfile {
  if (flag === 'benign') return diet;
  const rules = { ...diet.rules, [flag]: action };
  return { ...diet, rules, preset: detectPreset(rules, diet.minSeverityToEnforce) };
}

export function setSensitivity(diet: UserDietProfile, level: Sensitivity): UserDietProfile {
  return { ...diet, minSeverityToEnforce: level, preset: detectPreset(diet.rules, level) };
}

/** Lowercased, without a leading @, like the policy engine compares authors. */
export function normalizeAccount(raw: string): string | null {
  const account = normalizeAuthor(raw).replace(/\s+/g, ' ');
  return ACCOUNT_PATTERN.test(account) ? account : null;
}

export type TrustedAccountResult =
  { ok: true; diet: UserDietProfile } | { ok: false; error: string };

export function addTrustedAccount(diet: UserDietProfile, raw: string): TrustedAccountResult {
  const account = normalizeAccount(raw);
  if (!account) {
    return { ok: false, error: 'Use an Instagram handle or a LinkedIn name (letters and digits).' };
  }
  if (diet.allowlistedAuthors.includes(account)) {
    return { ok: false, error: `${account} is already trusted.` };
  }
  if (diet.allowlistedAuthors.length >= MAX_TRUSTED_ACCOUNTS) {
    return { ok: false, error: `You can trust up to ${MAX_TRUSTED_ACCOUNTS} accounts.` };
  }
  return { ok: true, diet: { ...diet, allowlistedAuthors: [...diet.allowlistedAuthors, account] } };
}

export function removeTrustedAccount(diet: UserDietProfile, account: string): UserDietProfile {
  return { ...diet, allowlistedAuthors: diet.allowlistedAuthors.filter((a) => a !== account) };
}

// ---- Validation -------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeDiet(raw: unknown, fallback: UserDietProfile): UserDietProfile {
  if (!isRecord(raw)) return fallback;

  const rules = { ...fallback.rules };
  if (isRecord(raw.rules)) {
    for (const { flag } of FILTER_CATEGORIES) {
      const action = raw.rules[flag];
      if (typeof action === 'string' && ACTIONS.has(action as EnforceAction)) {
        rules[flag] = action as EnforceAction;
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

  const accounts = new Set<string>();
  if (Array.isArray(raw.allowlistedAuthors)) {
    for (const entry of raw.allowlistedAuthors) {
      if (accounts.size >= MAX_TRUSTED_ACCOUNTS) break;
      const account = typeof entry === 'string' ? normalizeAccount(entry) : null;
      if (account) accounts.add(account);
    }
  }

  return {
    // Derived, so a stale or tampered preset id can't disagree with the rules.
    preset: detectPreset(rules, minSeverity),
    rules,
    minSeverityToEnforce: minSeverity,
    allowlistedAuthors: [...accounts],
    strictModeLocked:
      typeof raw.strictModeLocked === 'boolean' ? raw.strictModeLocked : fallback.strictModeLocked,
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
