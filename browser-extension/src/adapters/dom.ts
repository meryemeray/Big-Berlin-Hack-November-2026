/** Hosts created by NutriGuard itself; adapters must never treat them as posts. */
export const OWN_UI_SELECTOR = '[data-nutriguard-ui]';

/** Drops elements nested inside another element of the list, keeping document order. */
export function outermost(elements: Iterable<HTMLElement>): HTMLElement[] {
  const unique = [...new Set(elements)].filter((el) => !el.closest(OWN_UI_SELECTOR));
  return unique
    .filter((el) => !unique.some((other) => other !== el && other.contains(el)))
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

export function textOf(el: Element | null | undefined, maxLength = 500): string {
  const text = (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

export function altTexts(root: Element, limit = 5): string[] {
  return [...root.querySelectorAll<HTMLImageElement>('img[alt]')]
    .map((img) => img.alt.trim())
    .filter((alt) => alt.length > 0)
    .slice(0, limit);
}
