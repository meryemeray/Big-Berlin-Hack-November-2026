import type { EnforceAction, UserDietProfile } from '../../../shared/contracts.ts';
import type { FilterFlag } from './categories.ts';

/**
 * The fine-tuned Qwen3.5 model (ml/distil-content-guard) uses the extension's older flag
 * names and takes the user's choices as `policy: { flag: action }`. It has no flag for
 * doom / emotional manipulation, so that category can't be applied there.
 */
export const SLM_FLAGS: Partial<Record<FilterFlag, string>> = {
  scam_fomo: 'scam_fomo',
  dangerous_harm: 'dangerous_harm',
  political_outrage_bait: 'outrage_bait',
  ed_body_trigger: 'body_image_pressure',
  dark_pattern_urgency: 'dark_pattern_urgency',
};

export function dietToSlmPolicy(diet: UserDietProfile): Record<string, EnforceAction> {
  const policy: Record<string, EnforceAction> = {};
  for (const [flag, slmFlag] of Object.entries(SLM_FLAGS)) {
    if (slmFlag) policy[slmFlag] = diet.rules[flag as FilterFlag];
  }
  return policy;
}
