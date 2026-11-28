import { describe, expect, it } from 'vitest';
import {
  addTopic,
  applyPreset,
  defaultSettings,
  removeTopic,
  setAlwaysShowFollowing,
  setMaxGrade,
  setRule,
  setSensitivity,
  setTopicAction,
} from './settings.ts';
import { isLooser } from './strict-mode.ts';

const base = () => {
  const added = addTopic(setAlwaysShowFollowing(defaultSettings().diet, false), 'crypto', 'skip');
  if (!added.ok) throw new Error(added.error);
  return added.diet;
};

describe('isLooser', () => {
  it('is false for no change and for stricter changes', () => {
    const diet = base();
    expect(isLooser(diet, diet)).toBe(false);
    expect(isLooser(diet, setRule(diet, 'political_outrage_bait', 'skip'))).toBe(false);
    expect(isLooser(diet, setSensitivity(diet, 1))).toBe(false);
    const more = addTopic(diet, 'cats');
    expect(more.ok && isLooser(diet, more.diet)).toBe(false);
  });

  it('is true when a category shows more', () => {
    const diet = base();
    expect(isLooser(diet, setRule(diet, 'political_outrage_bait', 'allow'))).toBe(true);
    expect(isLooser(diet, setRule(diet, 'scam_fomo', 'blur'))).toBe(true); // skip → blur
  });

  it('is true for a lower sensitivity', () => {
    const diet = setSensitivity(base(), 2);
    expect(isLooser(diet, setSensitivity(diet, 3))).toBe(true);
  });

  it('is true when "people I follow" skip the filters again', () => {
    const diet = base();
    expect(isLooser(diet, setAlwaysShowFollowing(diet, true))).toBe(true);
    expect(isLooser(setAlwaysShowFollowing(diet, true), diet)).toBe(false);
  });

  it('is true when the Nutri-Score limit lets more grades through', () => {
    const diet = setMaxGrade(base(), 'C');
    expect(isLooser(diet, setMaxGrade(diet, 'D'))).toBe(true);
    expect(isLooser(diet, setMaxGrade(diet, 'B'))).toBe(false);
  });

  it('is true when a topic is removed or only blurred', () => {
    const diet = base();
    expect(isLooser(diet, removeTopic(diet, 'crypto'))).toBe(true);
    expect(isLooser(diet, setTopicAction(diet, 'crypto', 'blur'))).toBe(true);
  });

  it('catches a preset that shows more', () => {
    const strict = applyPreset(base(), 'low_outrage');
    expect(isLooser(strict, applyPreset(strict, 'calm_feed'))).toBe(true);
  });
});
