export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export type SurfaceTheme = 'light' | 'dark';

/**
 * Parses computed CSS colors: "rgb(1, 2, 3)", "rgba(1, 2, 3, 0.5)" and the
 * space-separated "rgb(1 2 3 / 50%)" form. Returns null for anything else.
 */
export function parseCssColor(value: string): Rgba | null {
  const match = value.trim().match(/^rgba?\((.+)\)$/i);
  if (!match?.[1]) return null;
  const parts = match[1]
    .replace(/\s*\/\s*/, ' ')
    .split(/[\s,]+/)
    .filter(Boolean);
  if (parts.length < 3) return null;
  const [r = NaN, g = NaN, b = NaN] = parts.slice(0, 3).map(Number);
  const alphaRaw = parts[3];
  const a =
    alphaRaw === undefined
      ? 1
      : alphaRaw.endsWith('%')
        ? Number(alphaRaw.slice(0, -1)) / 100
        : Number(alphaRaw);
  if ([r, g, b, a].some(Number.isNaN)) return null;
  return { r, g, b, a };
}

/** WCAG relative luminance, 0 (black) – 1 (white). */
export function relativeLuminance({ r, g, b }: Rgba): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function themeForBackground(color: Rgba): SurfaceTheme {
  return relativeLuminance(color) < 0.2 ? 'dark' : 'light';
}
