import { parseCssColor, type SurfaceTheme, themeForBackground } from '../core/color';

/**
 * Picks light or dark UI to match what the user actually sees behind `el`:
 * the first ancestor with a mostly opaque background decides. This follows the
 * site's own theme toggle (Instagram/LinkedIn dark mode), not just the OS setting.
 */
export function detectSurfaceTheme(el: Element): SurfaceTheme {
  for (let node: Element | null = el; node; node = node.parentElement) {
    const color = parseCssColor(getComputedStyle(node).backgroundColor);
    if (color && color.a >= 0.5) return themeForBackground(color);
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
