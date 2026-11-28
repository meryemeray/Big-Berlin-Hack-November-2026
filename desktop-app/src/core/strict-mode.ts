import type { EnforceAction } from '../../../shared/contracts.ts';
import { FILTER_CATEGORIES } from './categories.ts';
import type { AppDiet } from './settings.ts';

/** How much an action hides; same order as the bridge's ACTION_STRICTNESS. */
const STRICTNESS: Record<EnforceAction, number> = { allow: 0, warn: 1, blur: 2, skip: 3 };

/**
 * True if `next` lets through anything `current` would hide: a category or topic set to a
 * milder action, a removed topic, a lower sensitivity, a higher Nutri-Score limit, or
 * "people I follow" switched on.
 * In strict mode these changes need a fresh code; stricter changes never do.
 */
export function isLooser(current: AppDiet, next: AppDiet): boolean {
  for (const { flag } of FILTER_CATEGORIES) {
    if (STRICTNESS[next.rules[flag]] < STRICTNESS[current.rules[flag]]) return true;
  }
  // 1 acts on mild matches too, 3 only on severe ones.
  if (next.minSeverityToEnforce > current.minSeverityToEnforce) return true;
  if (next.alwaysShowFollowing && !current.alwaysShowFollowing) return true;
  // "Show posts graded A–C": a later letter lets more through ('E' = every grade).
  if (next.maxGrade > current.maxGrade) return true;
  for (const topic of current.customTopics) {
    const kept = next.customTopics.find(({ term }) => term === topic.term);
    if (!kept || STRICTNESS[kept.action] < STRICTNESS[topic.action]) return true;
  }
  return false;
}
