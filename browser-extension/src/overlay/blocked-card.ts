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
  for (const d of ['M4.5 6.5h15', 'M7.25 11.25h9.5', 'M9.75 16h4.5']) {
    const bar = document.createElementNS(ns, 'path');
    bar.setAttribute('d', d);
    svg.append(bar);
  }
  const dot = document.createElementNS(ns, 'circle');
  dot.setAttribute('cx', '12');
  dot.setAttribute('cy', '20');
  dot.setAttribute('r', '1.65');
  dot.setAttribute('fill', '#38d16a');
  dot.setAttribute('stroke', 'none');
  svg.append(dot);
  return svg;
}
