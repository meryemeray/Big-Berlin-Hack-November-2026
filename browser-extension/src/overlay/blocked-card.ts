import type { SurfaceTheme } from '../core/color';
import { gradeBand, NUTRI_GRADES, RULE_LABELS, verdictGrade } from '../core/rules';
import type { PostKind, Verdict } from '../core/types';
import { h } from './h';
import overlayCss from './blocked-card.css?inline';
import { shadowStyle } from './shadow-style';

/**
 * No card window in either layout: the text sits directly on the blurred content and
 * the whole blocked area acts as the glass surface for the hover light.
 * - `strip`: feed posts, collapsed to a short strip; compact text arrangement.
 * - `reel`: reels; a rounded, frosted surface fitted to the video.
 */
export type OverlayLayout = 'strip' | 'reel';
/** `ad`: a sponsored post the user chose to hide. No Nutri-Score, it isn't a verdict. */
export type OverlayVariant = 'content' | 'ad';

export interface BlockedOverlayOptions {
  verdict: Verdict;
  kind: PostKind;
  theme: SurfaceTheme;
  layout: OverlayLayout;
  variant?: OverlayVariant;
  /** Element whose pointer movement drives the hover light (the blocked post). */
  pointerTarget: HTMLElement;
  onReveal: () => void;
}

export interface BlockedOverlay {
  host: HTMLElement;
  /** Removes the overlay and any listeners it put on the page. */
  destroy: () => void;
}

/** Max parallax shift of the text, in px. Kept small on purpose. */
const MAX_PARALLAX = 3;

const SWALLOWED_EVENTS = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'auxclick',
  'touchstart',
  'touchend',
] as const;

/**
 * Renders the "Content blocked" overlay inside a Shadow DOM root.
 * Why: Shadow DOM isolates NutriGuard styles from aggressive Instagram/LinkedIn global CSS
 * resets, while swallowing pointer/touch events on the veil stops accidental clicks from
 * leaking through to like/open the hidden post underneath.
 */
export function createBlockedOverlay({
  verdict,
  kind,
  theme,
  layout,
  variant = 'content',
  pointerTarget,
  onReveal,
}: BlockedOverlayOptions): BlockedOverlay {
  const isAd = variant === 'ad';
  const host = h('div', {
    'data-nutriguard-ui': 'overlay',
    'data-theme': theme,
    'data-layout': layout,
  });
  const shadow = host.attachShadow({ mode: 'open' });

  const grade = verdictGrade(verdict);
  const band = gradeBand(grade);

  // The European Nutri-Score label: all five grades, this post's raised and enlarged.
  const nutriScore = h(
    'div',
    {
      class: 'nutri-score',
      role: 'img',
      'aria-label': `Nutri-Score ${grade}`,
      'data-grade': grade,
    },
    h('span', { class: 'nutri-label' }, 'Nutri-Score'),
    h(
      'span',
      { class: 'nutri-scale', 'aria-hidden': 'true' },
      ...NUTRI_GRADES.map((letter) =>
        h(
          'span',
          {
            class: `nutri-letter grade-${letter.toLowerCase()}${letter === grade ? ' is-active' : ''}`,
          },
          letter,
        ),
      ),
    ),
  );

  const revealButton = h(
    'button',
    { class: 'reveal', type: 'button' },
    isAd ? 'Show ad anyway' : `Show ${kind} anyway`,
  );
  revealButton.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    // Only a real click or key press reveals the post. The host page shares this DOM and could
    // call `revealButton.click()` (an untrusted synthetic event) to undo the user's filter.
    if (!event.isTrusted) return;
    onReveal();
  });

  const content = h(
    'div',
    {
      class: `content band-${band}`,
      role: 'group',
      'aria-label': isAd ? 'Ad blocked by Sift' : 'Content blocked by Sift',
    },
    h(
      'div',
      { class: 'head' },
      siftIcon(),
      h(
        'div',
        { class: 'heading' },
        h('div', { class: 'title' }, isAd ? 'Ad blocked' : 'Content blocked'),
        h('div', { class: 'brand' }, 'Sift'),
      ),
    ),
    h('p', { class: 'reason' }, verdict.reason),
    isAd ? null : nutriScore,
    isAd
      ? null
      : h(
          'div',
          { class: 'flags' },
          ...verdict.flags.map((flag) => h('span', { class: 'flag' }, RULE_LABELS[flag])),
        ),
    revealButton,
  );

  const veil = h('div', { class: 'veil' }, content);
  shadow.append(shadowStyle(overlayCss), veil);
  // The surface catches presses over the blocked area; keep them from bubbling to the
  // post's own handlers (open post, double-tap like, tap to pause). Wheel and hover pass.
  for (const type of SWALLOWED_EVENTS) {
    veil.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
  }

  const listeners = new AbortController();
  trackPointer(pointerTarget, veil, content, listeners.signal);

  return {
    host,
    destroy: () => {
      listeners.abort();
      host.remove();
    },
  };
}

/**
 * The blocked area is the glass: a soft light follows the pointer and the text drifts a
 * few px. We listen on the post itself (the overlay is pointer-events: none so the
 * site's own buttons keep working) and only light up while the pointer is over the
 * overlay's box, which can be smaller than the post (reels).
 */
function trackPointer(
  target: HTMLElement,
  veil: HTMLElement,
  content: HTMLElement,
  signal: AbortSignal,
): void {
  const deactivate = () => {
    veil.classList.remove('is-active');
    content.style.setProperty('--px', '0px');
    content.style.setProperty('--py', '0px');
  };
  target.addEventListener(
    'pointermove',
    (event) => {
      const rect = veil.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = (event.clientX - rect.left) / rect.width;
      const y = (event.clientY - rect.top) / rect.height;
      if (x < 0 || x > 1 || y < 0 || y > 1) {
        deactivate();
        return;
      }
      veil.classList.add('is-active');
      veil.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      veil.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
      content.style.setProperty('--px', `${((0.5 - x) * MAX_PARALLAX).toFixed(1)}px`);
      content.style.setProperty('--py', `${((0.5 - y) * MAX_PARALLAX).toFixed(1)}px`);
    },
    { signal },
  );
  target.addEventListener('pointerleave', deactivate, { signal });
}

function siftIcon(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const mound = document.createElementNS(ns, 'path');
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
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', cx);
    dot.setAttribute('cy', cy);
    dot.setAttribute('r', r);
    dot.setAttribute('fill', '#d99530');
    dot.setAttribute('stroke', 'none');
    svg.append(dot);
  }
  for (const x of ['4.5', '8.4', '12.5', '16.4']) {
    const seg = document.createElementNS(ns, 'rect');
    seg.setAttribute('x', x);
    seg.setAttribute('y', '7.1');
    seg.setAttribute('width', '3.1');
    seg.setAttribute('height', '1.7');
    seg.setAttribute('rx', '0.85');
    seg.setAttribute('fill', 'currentColor');
    seg.setAttribute('stroke', 'none');
    svg.append(seg);
  }
  const phone = document.createElementNS(ns, 'rect');
  phone.setAttribute('x', '7.1');
  phone.setAttribute('y', '10.1');
  phone.setAttribute('width', '9.8');
  phone.setAttribute('height', '12.1');
  phone.setAttribute('rx', '2.2');
  phone.setAttribute('fill', '#16ab54');
  phone.setAttribute('stroke', 'none');
  const screen = document.createElementNS(ns, 'rect');
  screen.setAttribute('x', '8.3');
  screen.setAttribute('y', '11.6');
  screen.setAttribute('width', '7.4');
  screen.setAttribute('height', '8.5');
  screen.setAttribute('rx', '1.1');
  screen.setAttribute('fill', '#fcfaf5');
  screen.setAttribute('stroke', 'none');
  const check = document.createElementNS(ns, 'path');
  check.setAttribute('d', 'M10.4 15.9L11.6 17.1L14 14.5');
  check.setAttribute('stroke', '#118f46');
  check.setAttribute('stroke-width', '1.35');
  check.setAttribute('fill', 'none');
  const bar = document.createElementNS(ns, 'rect');
  bar.setAttribute('x', '10.5');
  bar.setAttribute('y', '21');
  bar.setAttribute('width', '3');
  bar.setAttribute('height', '0.55');
  bar.setAttribute('rx', '0.275');
  bar.setAttribute('fill', '#ffffff');
  bar.setAttribute('fill-opacity', '0.88');
  bar.setAttribute('stroke', 'none');
  svg.append(phone, screen, check, bar);
  return svg;
}
