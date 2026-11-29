import type { NutriGrade } from '../../../shared/contracts.ts';

/** Same bands and wording as the extension (browser-extension/src/core/rules.ts). */
export type HealthBand = 'poor' | 'fair' | 'good';

export const HEALTH_BAND_LABELS: Record<HealthBand, string> = {
  poor: 'Unhealthy',
  fair: 'Questionable',
  good: 'Healthy',
};

export function healthBand(score: number): HealthBand {
  const s = Number.isFinite(score) ? Math.min(100, Math.max(0, Math.round(score))) : 0;
  if (s <= 33) return 'poor';
  if (s <= 66) return 'fair';
  return 'good';
}

export const NUTRI_SCALE: readonly NutriGrade[] = ['A', 'B', 'C', 'D', 'E'];

/**
 * Grade for a verdict without one (the fine-tuned Distil bridge only reports health). Same bands
 * as the extension and the nutriscore-v2 bridge: A ≈ 94, B ≈ 82, C ≈ 49–58, D ≈ 23–32, E ≈ 5–14.
 */
export function gradeFromHealth(score: number): NutriGrade {
  const s = Number.isFinite(score) ? Math.min(100, Math.max(0, Math.round(score))) : 0;
  if (s >= 88) return 'A';
  if (s >= 70) return 'B';
  if (s >= 40) return 'C';
  if (s >= 18) return 'D';
  return 'E';
}

export function gradeBand(grade: NutriGrade): HealthBand {
  return grade === 'A' || grade === 'B' ? 'good' : grade === 'C' ? 'fair' : 'poor';
}
