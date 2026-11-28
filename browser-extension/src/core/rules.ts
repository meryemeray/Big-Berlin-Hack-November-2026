import type { RuleFlag } from './types';

export const RULE_LABELS: Record<RuleFlag, string> = {
  scam_fomo: 'Scam / FOMO',
  dangerous_harm: 'Dangerous / Harmful',
  outrage_bait: 'Outrage bait',
  body_image_pressure: 'Body-image pressure',
  dark_pattern_urgency: 'Urgency dark pattern',
};

export type HealthBand = 'poor' | 'fair' | 'good';

export function clampScore(score: number): number {
  if (Number.isNaN(score)) return 0;
  return Math.min(100, Math.max(0, Math.round(score)));
}

export function healthBand(score: number): HealthBand {
  const s = clampScore(score);
  if (s <= 33) return 'poor';
  if (s <= 66) return 'fair';
  return 'good';
}

export const HEALTH_BAND_LABELS: Record<HealthBand, string> = {
  poor: 'Unhealthy',
  fair: 'Questionable',
  good: 'Healthy',
};
