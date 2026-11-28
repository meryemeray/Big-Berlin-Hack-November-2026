import { describe, expect, it } from 'vitest';
import { DIET_PRESETS } from '../../../shared/policy.ts';
import {
  addTopic,
  applyPreset,
  defaultSettings,
  detectPreset,
  MAX_TOPICS,
  mergeSettings,
  normalizeSettings,
  normalizeTopic,
  removeTopic,
  setAlwaysShowFollowing,
  setMaxGrade,
  setRule,
  setSensitivity,
  setTopicAction,
} from './settings.ts';

describe('defaults and presets', () => {
  it('starts on the Balanced preset with the local bridge', () => {
    const settings = defaultSettings();
    expect(settings.diet.preset).toBe('balanced');
    // The shared preset's "warn" rules become "blur": the extension treats them the same.
    expect(settings.diet.rules).toEqual({
      ...DIET_PRESETS.balanced.rules,
      emotional_doom_manip: 'blur',
      dark_pattern_urgency: 'blur',
    });
    expect(Object.values(settings.diet.rules)).not.toContain('warn');
    expect(settings.diet.strictModeLocked).toBe(false);
    expect(settings.diet.alwaysShowFollowing).toBe(true);
    expect(settings.diet.customTopics).toEqual([]);
    expect(settings.diet.allowlistedAuthors).toEqual([]);
    expect(settings.model).toEqual({ bridgeUrl: 'http://127.0.0.1:8787', modelId: null });
  });

  it('applies a preset but keeps your topics and the follow switch, never strict mode', () => {
    const base = setAlwaysShowFollowing(defaultSettings().diet, false);
    const added = addTopic(base, 'cat');
    if (!added.ok) throw new Error(added.error);
    const next = applyPreset(added.diet, 'ed_recovery');
    expect(next.preset).toBe('ed_recovery');
    expect(next.rules.ed_body_trigger).toBe('skip');
    expect(next.customTopics).toEqual([{ term: 'cat', action: 'blur' }]);
    expect(next.alwaysShowFollowing).toBe(false);
    // The shared preset sets strictModeLocked: true; only the 2FA flow may do that.
    expect(DIET_PRESETS.ed_recovery.strictModeLocked).toBe(true);
    expect(next.strictModeLocked).toBe(false);
  });

  it('detects presets from rules and falls back to custom', () => {
    const rules = applyPreset(defaultSettings().diet, 'low_outrage').rules;
    expect(detectPreset(rules, 1)).toBe('low_outrage');
    expect(detectPreset(rules, 2)).toBe('custom');
    expect(detectPreset({ ...rules, scam_fomo: 'allow' }, 1)).toBe('custom');
  });

  it('reads "warn" as "blur", so Calm feed is the same as Balanced', () => {
    expect(detectPreset(DIET_PRESETS.calm_feed.rules, 1)).toBe('balanced');
    expect(detectPreset(DIET_PRESETS.balanced.rules, 1)).toBe('balanced');
  });

  it('switches to custom when a rule is edited, and back when it matches again', () => {
    const balanced = defaultSettings().diet;
    const edited = setRule(balanced, 'scam_fomo', 'allow');
    expect(edited.preset).toBe('custom');
    expect(setRule(edited, 'scam_fomo', 'skip').preset).toBe('balanced');
  });

  it('recognises a preset reached by editing', () => {
    const edited = setRule(defaultSettings().diet, 'political_outrage_bait', 'skip');
    expect(edited.preset).toBe('low_outrage');
  });

  it('never stores "warn"', () => {
    const diet = setRule(defaultSettings().diet, 'scam_fomo', 'warn');
    expect(diet.rules.scam_fomo).toBe('blur');
    for (const id of ['balanced', 'low_outrage', 'ed_recovery', 'anti_scam'] as const) {
      expect(Object.values(applyPreset(diet, id).rules)).not.toContain('warn');
    }
  });

  it('ignores rules for benign content', () => {
    const diet = defaultSettings().diet;
    expect(setRule(diet, 'benign', 'skip')).toBe(diet);
  });

  it('changes sensitivity and re-detects the preset', () => {
    const diet = setSensitivity(defaultSettings().diet, 3);
    expect(diet.minSeverityToEnforce).toBe(3);
    expect(diet.preset).toBe('custom');
  });
});

describe('people you follow', () => {
  it('is on by default and can be switched off', () => {
    const diet = defaultSettings().diet;
    expect(diet.alwaysShowFollowing).toBe(true);
    expect(setAlwaysShowFollowing(diet, false).alwaysShowFollowing).toBe(false);
  });
});

describe('Nutri-Score limit', () => {
  it('shows every grade by default, and a preset keeps the limit', () => {
    expect(defaultSettings().diet.maxGrade).toBe('E');
    const limited = setMaxGrade(defaultSettings().diet, 'C');
    expect(limited.maxGrade).toBe('C');
    expect(applyPreset(limited, 'ed_recovery').maxGrade).toBe('C');
  });

  it('keeps a saved grade and drops anything else', () => {
    expect(normalizeSettings({ diet: { maxGrade: 'D' } }).diet.maxGrade).toBe('D');
    for (const bad of ['F', 'c', 3, null]) {
      expect(normalizeSettings({ diet: { maxGrade: bad } }).diet.maxGrade, String(bad)).toBe('E');
    }
  });
});

describe('your topics', () => {
  it('normalizes words and phrases like the bridge', () => {
    expect(normalizeTopic('  #Cat ')).toBe('cat');
    expect(normalizeTopic('Climate   Change')).toBe('climate change');
    expect(normalizeTopic('K-Pop')).toBe('k-pop');
    expect(normalizeTopic('Katzen')).toBe('katzen');
    expect(normalizeTopic('')).toBeNull();
    expect(normalizeTopic('<script>')).toBeNull();
    expect(normalizeTopic('-cat')).toBeNull();
    expect(normalizeTopic('a'.repeat(41))).toBeNull();
  });

  it('adds with Blur, rejects duplicates, changes the action and removes', () => {
    const added = addTopic(defaultSettings().diet, '#Cats');
    if (!added.ok) throw new Error(added.error);
    expect(added.diet.customTopics).toEqual([{ term: 'cats', action: 'blur' }]);
    expect(addTopic(added.diet, 'CATS')).toMatchObject({ ok: false });
    expect(addTopic(added.diet, '!!')).toMatchObject({ ok: false });
    const changed = setTopicAction(added.diet, 'cats', 'skip');
    expect(changed.customTopics).toEqual([{ term: 'cats', action: 'skip' }]);
    expect(removeTopic(changed, 'cats').customTopics).toEqual([]);
  });

  it('caps the list', () => {
    const full = {
      ...defaultSettings().diet,
      customTopics: Array.from({ length: MAX_TOPICS }, (_, i) => ({
        term: `topic ${i}`,
        action: 'blur' as const,
      })),
    };
    expect(addTopic(full, 'one more')).toMatchObject({ ok: false });
  });
});

describe('normalizeSettings', () => {
  it('returns defaults for garbage', () => {
    expect(normalizeSettings(null)).toEqual(defaultSettings());
    expect(normalizeSettings('nope')).toEqual(defaultSettings());
    expect(normalizeSettings([])).toEqual(defaultSettings());
  });

  it('keeps valid values and drops invalid ones', () => {
    const settings = normalizeSettings({
      diet: {
        preset: 'ed_recovery', // stale: rules below don't match it
        rules: {
          scam_fomo: 'blur',
          dangerous_harm: 'explode',
          dark_pattern_urgency: 'warn', // settings saved before Warn was removed
          benign: 'skip',
          extra: 'skip',
        },
        minSeverityToEnforce: 7,
        allowlistedAuthors: ['@Ok'], // trusted accounts are gone
        strictModeLocked: 'yes',
        alwaysShowFollowing: 'yes',
        customTopics: [
          { term: ' #Cat ', action: 'skip' },
          { term: 'cat', action: 'blur' },
          { term: '<bad>', action: 'blur' },
          { term: 'dogs', action: 'explode' },
          'not an object',
        ],
      },
      model: { bridgeUrl: 'https://evil.example', modelId: '../../etc/passwd' },
    });
    expect(settings.diet.rules.scam_fomo).toBe('blur');
    expect(settings.diet.rules.dangerous_harm).toBe('skip'); // default kept
    expect(settings.diet.rules.dark_pattern_urgency).toBe('blur');
    expect(settings.diet.rules.benign).toBe('allow'); // always shown
    expect(settings.diet.rules).not.toHaveProperty('extra');
    expect(settings.diet.minSeverityToEnforce).toBe(1);
    expect(settings.diet.allowlistedAuthors).toEqual([]);
    expect(settings.diet.strictModeLocked).toBe(false);
    expect(settings.diet.alwaysShowFollowing).toBe(true);
    expect(settings.diet.customTopics).toEqual([
      { term: 'cat', action: 'skip' },
      { term: 'dogs', action: 'blur' },
    ]);
    expect(settings.diet.preset).toBe('custom');
    expect(settings.model).toEqual({ bridgeUrl: 'http://127.0.0.1:8787', modelId: null });
  });

  it('accepts a local bridge and a valid model id', () => {
    const settings = normalizeSettings({
      model: { bridgeUrl: 'localhost:9000', modelId: 'distil-lfm2-350m-v1' },
    });
    expect(settings.model).toEqual({
      bridgeUrl: 'http://localhost:9000',
      modelId: 'distil-lfm2-350m-v1',
    });
  });
});

describe('mergeSettings', () => {
  it('merges a model patch without touching the diet', () => {
    const current = defaultSettings();
    const next = mergeSettings(current, { model: { modelId: 'base-qwen3-0.6b' } });
    expect(next.model).toEqual({ bridgeUrl: current.model.bridgeUrl, modelId: 'base-qwen3-0.6b' });
    expect(next.diet).toEqual(current.diet);
  });

  it('never changes strict mode through a patch', () => {
    const current = defaultSettings();
    const locked = { ...current, diet: { ...current.diet, strictModeLocked: true } };
    const unlocked = mergeSettings(locked, { diet: { ...locked.diet, strictModeLocked: false } });
    expect(unlocked.diet.strictModeLocked).toBe(true);
    const relocked = mergeSettings(current, { diet: { ...current.diet, strictModeLocked: true } });
    expect(relocked.diet.strictModeLocked).toBe(false);
  });

  it('ignores non-object patches', () => {
    const current = defaultSettings();
    expect(mergeSettings(current, 'x')).toBe(current);
  });
});
