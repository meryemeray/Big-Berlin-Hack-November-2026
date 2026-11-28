import { describe, expect, it } from 'vitest';
import { defaultSettings, setRule } from './settings.ts';
import { dietToSlmPolicy } from './slm.ts';

describe('dietToSlmPolicy', () => {
  it('maps the filters to the fine-tuned model’s flag names', () => {
    const diet = setRule(defaultSettings().diet, 'political_outrage_bait', 'skip');
    expect(dietToSlmPolicy(diet)).toEqual({
      scam_fomo: 'skip',
      dangerous_harm: 'skip',
      outrage_bait: 'skip',
      body_image_pressure: 'blur',
      dark_pattern_urgency: 'blur',
    });
  });
});
