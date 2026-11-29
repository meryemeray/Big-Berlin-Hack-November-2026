import { describe, expect, it } from 'vitest';
import { briefForPlatform, briefForUrl } from './platform-brief';

describe('platform nutrition brief', () => {
  it('returns nutrition facts dossiers for Instagram and LinkedIn', () => {
    const ig = briefForPlatform('instagram');
    expect(ig.effectiveGrade).toBe('D');
    expect(ig.scamRisk).toBe('high');
    expect(ig.scamScore).toBeGreaterThanOrEqual(70);
    expect(ig.watchOuts.length).toBeGreaterThanOrEqual(3);

    const li = briefForPlatform('linkedin');
    expect(li.effectiveGrade).toBe('C');
    expect(li.scamRisk).toBe('moderate');
  });

  it('matches known domains and subdomains by URL and ignores unknown or invalid URLs', () => {
    expect(briefForUrl('https://www.temu.com/goods.html')?.scamRisk).toBe('critical');
    expect(briefForUrl('https://m.tiktok.com/@creator/video/123')?.effectiveGrade).toBe('E');
    expect(briefForUrl('https://en.wikipedia.org/wiki/Dark_pattern')?.effectiveGrade).toBe('A');
    expect(briefForUrl('https://example.org')).toBeNull();
    expect(briefForUrl('not-a-url')).toBeNull();
    expect(briefForUrl(undefined)).toBeNull();
  });
});
