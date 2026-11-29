type Child = Node | string | null | undefined | false;

/**
 * Tiny zero-innerHTML DOM builder for injected feed overlays.
 * Why: untrusted feed captions and local model explanations are appended strictly as Text nodes
 * and inline event-handler attributes (`on*`) are rejected, preventing DOM-based XSS inside
 * third-party origins (Instagram/LinkedIn).
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (/^on/i.test(name)) continue;
    el.setAttribute(name, value);
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return el;
}
