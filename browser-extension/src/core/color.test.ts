import { describe, expect, it } from 'vitest';
import { parseCssColor, relativeLuminance, themeForBackground } from './color';

describe('parseCssColor', () => {
  it('parses the computed-style forms browsers return', () => {
    expect(parseCssColor('rgb(255, 255, 255)')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseCssColor('rgba(0, 0, 0, 0)')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseCssColor('rgb(10 20 30 / 50%)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(parseCssColor('rgb(10 20 30 / 0.25)')).toEqual({ r: 10, g: 20, b: 30, a: 0.25 });
  });

  it('returns null for unsupported values', () => {
    expect(parseCssColor('transparent')).toBeNull();
    expect(parseCssColor('color(srgb 1 1 1)')).toBeNull();
    expect(parseCssColor('rgb(1, 2)')).toBeNull();
  });
});

describe('theme detection', () => {
  it('maps page backgrounds to a surface theme', () => {
    const black = { r: 0, g: 0, b: 0, a: 1 };
    const white = { r: 255, g: 255, b: 255, a: 1 };
    const linkedinBeige = { r: 244, g: 242, b: 238, a: 1 };
    const instagramDarkGray = { r: 18, g: 18, b: 18, a: 1 };
    expect(relativeLuminance(black)).toBe(0);
    expect(relativeLuminance(white)).toBeCloseTo(1);
    expect(themeForBackground(black)).toBe('dark');
    expect(themeForBackground(instagramDarkGray)).toBe('dark');
    expect(themeForBackground(white)).toBe('light');
    expect(themeForBackground(linkedinBeige)).toBe('light');
  });
});
