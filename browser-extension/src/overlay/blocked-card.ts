import type { SurfaceTheme } from '../core/color';
import { clampScore, HEALTH_BAND_LABELS, healthBand, RULE_LABELS } from '../core/rules';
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
/** `ad`: a sponsored post the user chose to hide. No health score, it isn't a verdict. */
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

/** Renders the "Content blocked" overlay into an isolated shadow root. */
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

  const score = clampScore(verdict.healthScore);
  const band = healthBand(score);

  // Set via CSSOM rather than a style attribute so strict page CSPs can't block it.
  const meterFill = h('div', { class: 'meter-fill' });
  meterFill.style.width = `${score}%`;
  const meter = h(
    'div',
    {
      class: 'meter',
      role: 'meter',
      'aria-label': 'Content health',
      'aria-valuemin': '0',
      'aria-valuemax': '100',
      'aria-valuenow': String(score),
    },
    meterFill,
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

  const gradePill = verdict.grade
    ? h(
        'span',
        {
          class: `grade-pill grade-${verdict.grade.toLowerCase()}`,
          'data-grade': verdict.grade,
          'aria-label': `Nutri-Score grade ${verdict.grade}`,
        },
        `Nutri-Score ${verdict.grade}`,
      )
    : null;

  const content = h(
    'div',
    {
      class: `content band-${band}`,
      role: 'group',
      'aria-label': isAd ? 'Ad blocked by NutriGuard' : 'Content blocked by NutriGuard',
    },
    h(
      'div',
      { class: 'head' },
      shieldIcon(),
      h(
        'div',
        { class: 'heading' },
        h('div', { class: 'title' }, isAd ? 'Ad blocked' : 'Content blocked'),
        h('div', { class: 'brand' }, 'NutriGuard'),
        gradePill,
      ),
    ),
    h('p', { class: 'reason' }, verdict.reason),
    isAd
      ? null
      : h(
          'div',
          { class: 'health' },
          h(
            'div',
            { class: 'health-row' },
            h('span', { class: 'health-label' }, 'Health'),
            h('span', { class: 'health-value' }, `${score}/100 · ${HEALTH_BAND_LABELS[band]}`),
          ),
          meter,
        ),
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

function shieldIcon(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const shield = document.createElementNS(ns, 'path');
  shield.setAttribute('d', 'M12 3.2 19 6v5.3c0 4.3-2.9 8-7 9.5-4.1-1.5-7-5.2-7-9.5V6l7-2.8Z');
  const slash = document.createElementNS(ns, 'path');
  slash.setAttribute('d', 'M9 9l6 6M15 9l-6 6');
  svg.append(shield, slash);
  return svg;
}
