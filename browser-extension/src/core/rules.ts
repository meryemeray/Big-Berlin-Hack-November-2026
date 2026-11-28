import type { NutriGrade, RuleFlag, Verdict } from './types';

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

/** Nutri-Score grades, best to worst. */
export const NUTRI_GRADES: readonly NutriGrade[] = ['A', 'B', 'C', 'D', 'E'];

/**
 * Grade for a verdict that comes without one (the fine-tuned Distil bridge and the demo verdict
 * only give a 0–100 health score). Same bands the nutriscore-v2 bridge uses to turn a grade into
 * a health score: A ≈ 94, B ≈ 82, C ≈ 49–58, D ≈ 23–32, E ≈ 5–14.
 */
export function gradeFromHealth(score: number): NutriGrade {
  const s = clampScore(score);
  if (s >= 88) return 'A';
  if (s >= 70) return 'B';
  if (s >= 40) return 'C';
  if (s >= 18) return 'D';
  return 'E';
}

export function verdictGrade(verdict: Pick<Verdict, 'grade' | 'healthScore'>): NutriGrade {
  return verdict.grade ?? gradeFromHealth(verdict.healthScore);
}

export function gradeBand(grade: NutriGrade): HealthBand {
  return grade === 'A' || grade === 'B' ? 'good' : grade === 'C' ? 'fair' : 'poor';
}
