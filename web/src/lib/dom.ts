type AttrValue = string | number | boolean | null | undefined;
type Child = Node | string | null | undefined | false;

const SVG_NS = 'http://www.w3.org/2000/svg';
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction']);
const UNSAFE_URI_RE = /^\s*(?:javascript|data|vbscript):/i;

/**
 * Safe zero-innerHTML DOM element builder.
 * Why: all text children become plain Text nodes, inline `on*` event attributes are rejected,
 * and `javascript:`/`data:` URLs are blocked on navigation attributes — eliminating DOM XSS
 * across the landing portal and interactive playground under strict `style-src 'self'` CSP.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, AttrValue> = {},
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (/^on/i.test(name)) continue;
    const strVal = value === true ? '' : String(value);
    if (URL_ATTRS.has(name.toLowerCase()) && UNSAFE_URI_RE.test(strVal)) continue;
    el.setAttribute(name, strVal);
  }
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false) {
      el.append(child);
    }
  }
  return el;
}

const STROKE_PATHS = {
  sift: [],
  shield: ['M12 3 4.5 6v5.6c0 4.5 3.2 8.3 7.5 9.4 4.3-1.1 7.5-4.9 7.5-9.4V6Z'],
  download: ['M12 4v11', 'M7.5 11.5 12 16l4.5-4.5', 'M5 19.5h14'],
  check: ['M5 12.5 9.5 17 19 7.5'],
  copy: [
    'M9 9h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z',
    'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  ],
  external: ['M14 5h5v5', 'M10 14 19 5', 'M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4'],
  sun: [
    'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
    'M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  ],
  moon: ['M20.2 14.8A8.5 8.5 0 0 1 9.2 3.8a8.5 8.5 0 1 0 11 11Z'],
  lock: [
    'M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z',
    'M8 11V7.5a4 4 0 0 1 8 0V11',
  ],
  chip: [
    'M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z',
    'M10 10h4v4h-4Z',
    'M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3',
  ],
  eye: [
    'M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z',
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  ],
  eyeOff: [
    'M3 3l18 18',
    'M10.6 10.6a2.5 2.5 0 0 0 3.4 3.4',
    'M9.9 5.3A9.6 9.6 0 0 1 12 5c6 0 9.5 7 9.5 7a16.8 16.8 0 0 1-3.1 4.1',
    'M6.2 6.2A16.5 16.5 0 0 0 2.5 12s3.5 7 9.5 7a9.7 9.7 0 0 0 4.3-1',
  ],
  chrome: [
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
    'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
    'M12 8.5h8.2M8.9 13.7 4.7 6.6M15.1 13.7l-4.2 7.1',
  ],
  firefox: [
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
    'M15.5 8.5c-1.8-.9-4-.4-5 1.3-1 1.7-.4 4 1.3 5 1.6.9 3.6.5 4.7-.9',
  ],
  apple: [
    'M12 7c1.6-2 4-2 5.2-.3 1.4 2 .8 6-1.2 9.2-.8 1.2-1.7 2.1-2.8 2.1-.9 0-1.4-.5-2.2-.5s-1.3.5-2.2.5c-1.1 0-2-.9-2.8-2.1-2-3.2-2.6-7.2-1.2-9.2C6 5 8.4 5 10 7c.6.4 1.4.4 2 0Z',
    'M12 5.5c.3-1.4 1.3-2.4 2.5-2.8',
  ],
  windows: [
    'M4 5.8 11 4.8v6.5H4V5.8Z',
    'M12.5 4.6 20 3.5v7.8h-7.5V4.6Z',
    'M4 12.8h7v6.5l-7-1v-5.5Z',
    'M12.5 12.8H20v7.7l-7.5-1.1v-6.6Z',
  ],
  linux: [
    'M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11Z',
    'M8 9.5 11 12l-3 2.5',
    'M12.5 14.5H16',
  ],
  chevronDown: ['M6.5 9.5 12 15l5.5-5.5'],
  arrowRight: ['M5 12h14', 'M13.5 6.5 19 12l-5.5 5.5'],
  sparkles: ['M12 3.5 13.9 10.1 20.5 12 13.9 13.9 12 20.5 10.1 13.9 3.5 12 10.1 10.1Z'],
  heart: [
    'M12 20.4s-7.5-4.7-9.2-9.2C1.7 8.1 3.7 5 7 5c1.9 0 3.5 1 5 2.7C13.5 6 15.1 5 17 5c3.3 0 5.3 3.1 4.2 6.2-1.7 4.5-9.2 9.2-9.2 9.2Z',
  ],
  comment: ['M20 11.5a7.5 7.5 0 0 1-11 6.6L4 19.5l1.4-4.7A7.5 7.5 0 1 1 20 11.5Z'],
  send: ['M21 4 10 15', 'M21 4 14 21l-4-6-6-4 17-7Z'],
  bookmark: ['M6.5 4.5h11a1 1 0 0 1 1 1V20l-6.5-4-6.5 4V5.5a1 1 0 0 1 1-1Z'],
  more: ['M6 12h.01M12 12h.01M18 12h.01'],
  thumbsUp: [
    'M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3Zm0 0 3.6-6.7A1.5 1.5 0 0 1 13 5.2V9h5.6a2 2 0 0 1 1.96 2.4l-1.3 6.5A2 2 0 0 1 17.3 20H7',
  ],
  repost: ['M17 2.5 20.5 6 17 9.5', 'M3.5 11V9a3 3 0 0 1 3-3h14', 'M7 21.5 3.5 18 7 14.5', 'M20.5 13v2a3 3 0 0 1-3 3h-14'],
  globe: [
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
    'M3.6 9h16.8M3.6 15h16.8',
    'M12 3a13 13 0 0 1 0 18 13 13 0 0 1 0-18Z',
  ],
  github: [
    'M9 19c-4 1.3-4-2-5.5-2.5m11 4.5v-3.2a2.8 2.8 0 0 0-.8-2.2c2.7-.3 5.5-1.3 5.5-6a4.7 4.7 0 0 0-1.2-3.2 4.3 4.3 0 0 0-.1-3.2s-1-.3-3.3 1.2a11.4 11.4 0 0 0-6 0C6.3 2.9 5.3 3.2 5.3 3.2a4.3 4.3 0 0 0-.1 3.2A4.7 4.7 0 0 0 4 9.6c0 4.7 2.8 5.7 5.5 6a2.8 2.8 0 0 0-.8 2.2V21',
  ],
} as const;

export type IconName = keyof typeof STROKE_PATHS;

export function icon(name: IconName, className = 'icon'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', name === 'sift' ? '1.55' : '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);

  for (const d of STROKE_PATHS[name]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  if (name === 'sift') {
    const mound = document.createElementNS(SVG_NS, 'path');
    mound.setAttribute('d', 'M6.5 6.8C7.7 4 10 3.2 12 3.2C14 3.2 16.3 4 17.5 6.8H6.5Z');
    mound.setAttribute('fill', '#ebb451');
    mound.setAttribute('fill-opacity', '0.32');
    mound.setAttribute('stroke', 'none');
    svg.append(mound);

    const grains: ReadonlyArray<readonly [string, string, string]> = [
      ['7.8', '5.7', '0.7'],
      ['9.8', '4.3', '0.8'],
      ['12', '3.9', '0.9'],
      ['14.2', '4.3', '0.8'],
      ['16.2', '5.7', '0.7'],
      ['10.9', '5.9', '0.65'],
      ['13.1', '5.9', '0.65'],
    ];
    for (const [cx, cy, r] of grains) {
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', cx);
      dot.setAttribute('cy', cy);
      dot.setAttribute('r', r);
      dot.setAttribute('fill', '#d99530');
      dot.setAttribute('stroke', 'none');
      svg.append(dot);
    }

    for (const x of ['4.5', '8.4', '12.5', '16.4']) {
      const seg = document.createElementNS(SVG_NS, 'rect');
      seg.setAttribute('x', x);
      seg.setAttribute('y', '7.1');
      seg.setAttribute('width', '3.1');
      seg.setAttribute('height', '1.7');
      seg.setAttribute('rx', '0.85');
      seg.setAttribute('fill', 'currentColor');
      seg.setAttribute('stroke', 'none');
      svg.append(seg);
    }

    const phone = document.createElementNS(SVG_NS, 'rect');
    phone.setAttribute('x', '7.1');
    phone.setAttribute('y', '10.1');
    phone.setAttribute('width', '9.8');
    phone.setAttribute('height', '12.1');
    phone.setAttribute('rx', '2.2');
    phone.setAttribute('fill', '#16ab54');
    phone.setAttribute('stroke', 'none');
    const screen = document.createElementNS(SVG_NS, 'rect');
    screen.setAttribute('x', '8.3');
    screen.setAttribute('y', '11.6');
    screen.setAttribute('width', '7.4');
    screen.setAttribute('height', '8.5');
    screen.setAttribute('rx', '1.1');
    screen.setAttribute('fill', '#fcfaf5');
    screen.setAttribute('stroke', 'none');
    const check = document.createElementNS(SVG_NS, 'path');
    check.setAttribute('d', 'M10.4 15.9L11.6 17.1L14 14.5');
    check.setAttribute('stroke', '#118f46');
    check.setAttribute('stroke-width', '1.35');
    check.setAttribute('fill', 'none');
    const bar = document.createElementNS(SVG_NS, 'rect');
    bar.setAttribute('x', '10.5');
    bar.setAttribute('y', '21');
    bar.setAttribute('width', '3');
    bar.setAttribute('height', '0.55');
    bar.setAttribute('rx', '0.275');
    bar.setAttribute('fill', '#ffffff');
    bar.setAttribute('fill-opacity', '0.88');
    bar.setAttribute('stroke', 'none');
    svg.append(phone, screen, check, bar);
  }
  return svg;
}

/**
 * Adds the signature soft specular pointer light to `[data-glass]` surfaces.
 */
export function wireGlassPointerLight(root: HTMLElement | Document = document): void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) return;

  root.addEventListener('pointermove', (event: Event) => {
    const pe = event as PointerEvent;
    const target = (pe.target as Element | null)?.closest<HTMLElement>('[data-glass]');
    if (!target) return;
    const rect = target.getBoundingClientRect();
    target.style.setProperty('--mx', `${Math.round(pe.clientX - rect.left)}px`);
    target.style.setProperty('--my', `${Math.round(pe.clientY - rect.top)}px`);
    target.classList.add('is-lit');
  });

  root.addEventListener(
    'pointerleave',
    (event) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches?.('[data-glass]')) {
        target.classList.remove('is-lit');
      }
    },
    true,
  );
}

/**
 * Adds the exact extension frosted-veil specular light + subtle 3px text parallax.
 */
export function wireVeilParallax(veil: HTMLElement, content: HTMLElement): void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) return;

  veil.addEventListener('pointermove', (event) => {
    const rect = veil.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const nx = rect.width ? (x / rect.width - 0.5) * 2 : 0;
    const ny = rect.height ? (y / rect.height - 0.5) * 2 : 0;

    veil.style.setProperty('--mx', `${Math.round(x)}px`);
    veil.style.setProperty('--my', `${Math.round(y)}px`);
    veil.classList.add('is-active');

    content.style.setProperty('--px', `${(nx * 3).toFixed(1)}px`);
    content.style.setProperty('--py', `${(ny * 3).toFixed(1)}px`);
  });

  veil.addEventListener('pointerleave', () => {
    veil.classList.remove('is-active');
    content.style.setProperty('--px', '0px');
    content.style.setProperty('--py', '0px');
  });
}
