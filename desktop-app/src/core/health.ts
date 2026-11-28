/** Same bands and wording as the extension's health meter (browser-extension/src/core/rules.ts). */
export type HealthBand = 'poor' | 'fair' | 'good';

export const HEALTH_BAND_LABELS: Record<HealthBand, string> = {
  poor: 'Unhealthy',
  fair: 'Questionable',
  good: 'Healthy',
};

export function healthBand(score: number): HealthBand {
  if (score <= 33) return 'poor';
  if (score <= 66) return 'fair';
  return 'good';
}
