import type { ContentFlag, DietPresetId, EnforceAction } from '../../../shared/contracts.ts';

/** Every flag the model can raise except `benign`, which is always shown. */
export type FilterFlag = Exclude<ContentFlag, 'benign'>;
export type PresetId = Exclude<DietPresetId, 'custom'>;
/**
 * What the app lets you pick. The extension blurs "warn" verdicts exactly like "blur",
 * so offering both would suggest a difference that isn't there.
 */
export type AppAction = Exclude<EnforceAction, 'warn'>;
export type Sensitivity = 1 | 2 | 3;

export interface FilterCategory {
  flag: FilterFlag;
  title: string;
  description: string;
}

/** User-facing names for the model's taxonomy (shared/contracts.ts), most asked-for first. */
export const FILTER_CATEGORIES: readonly FilterCategory[] = [
  {
    flag: 'political_outrage_bait',
    title: 'Politics & outrage bait',
    description: 'Partisan rage bait, polarizing flame wars and panic-driven conspiracy posts.',
  },
  {
    flag: 'dangerous_harm',
    title: 'Graphic & dangerous content',
    description:
      'Graphic shock media, violence, risky challenges and dangerous health misinformation.',
  },
  {
    flag: 'ed_body_trigger',
    title: 'Body image & diet triggers',
    description: 'Extreme dieting, body checking, appearance ratings and insecurity-driven ads.',
  },
  {
    flag: 'emotional_doom_manip',
    title: 'Doom & emotional manipulation',
    description: 'Engineered despair, sad-fishing, doom spirals and burnout shaming.',
  },
  {
    flag: 'scam_fomo',
    title: 'Scams & get-rich-quick',
    description: 'Crypto lures, DM cash schemes, fake giveaways and hustle-course FOMO.',
  },
  {
    flag: 'dark_pattern_urgency',
    title: 'Fake urgency & dark patterns',
    description: 'Fake countdowns, artificial scarcity, confirmshaming and disguised ads.',
  },
];

export interface ActionOption {
  action: AppAction;
  label: string;
  /** What happens to a matching post, e.g. for the test result. */
  outcome: string;
}

/** Wording matches the extension: "Blur" keeps a reveal button, "Remove" is destroy mode. */
export const ACTION_OPTIONS: readonly ActionOption[] = [
  { action: 'allow', label: 'Show', outcome: 'Shown as usual' },
  { action: 'blur', label: 'Blur', outcome: 'Blurred until you reveal it' },
  { action: 'skip', label: 'Remove', outcome: 'Removed from your feed' },
];

export function toAppAction(action: EnforceAction): AppAction {
  return action === 'warn' ? 'blur' : action;
}

/** What happens to a post for any verdict, including "warn" from a model or the bridge. */
export function actionOutcome(action: EnforceAction): string {
  const appAction = toAppAction(action);
  return ACTION_OPTIONS.find((option) => option.action === appAction)?.outcome ?? '';
}

export interface PresetOption {
  id: PresetId;
  title: string;
  description: string;
}

/**
 * Descriptions follow the rules in shared/policy.ts DIET_PRESETS with "warn" read as
 * "blur". That makes calm_feed identical to balanced, so the app doesn't offer it.
 */
export const PRESET_OPTIONS: readonly PresetOption[] = [
  {
    id: 'balanced',
    title: 'Balanced',
    description: 'Removes scams and dangerous posts, blurs everything else that’s harmful.',
  },
  {
    id: 'low_outrage',
    title: 'No politics',
    description:
      'Also removes political outrage. Blurs doom, body-image triggers and fake urgency.',
  },
  {
    id: 'ed_recovery',
    title: 'ED recovery',
    description: 'Also removes body-image and diet triggers. Blurs the rest.',
  },
  {
    id: 'anti_scam',
    title: 'Light touch',
    description:
      'Removes scams and dangerous posts, blurs body-image triggers and fake urgency, shows the rest.',
  },
];

export interface SensitivityOption {
  level: Sensitivity;
  label: string;
  hint: string;
}

/** Maps to UserDietProfile.minSeverityToEnforce: the lowest severity that triggers a rule. */
export const SENSITIVITY_OPTIONS: readonly SensitivityOption[] = [
  { level: 1, label: 'High', hint: 'Acts on mild cases too.' },
  { level: 2, label: 'Medium', hint: 'Acts on moderate and severe cases.' },
  { level: 3, label: 'Low', hint: 'Only acts on severe cases.' },
];
