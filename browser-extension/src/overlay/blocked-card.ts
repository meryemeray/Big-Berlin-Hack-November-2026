import type { SurfaceTheme } from '../core/color';
import { clampScore, HEALTH_BAND_LABELS, healthBand, RULE_LABELS } from '../core/rules';
import type { PostKind, Verdict } from '../core/types';
import { h } from './h';
import cardCss from './blocked-card.css?inline';
import { shadowStyle } from './shadow-style';

export interface BlockedCardOptions {
  verdict: Verdict;
  kind: PostKind;
  theme: SurfaceTheme;
  onReveal: () => void;
}

/** Max tilt in degrees while the pointer moves over the glass. */
const MAX_TILT = 5;

/** Renders the "Content blocked" glass card into an isolated shadow root and returns its host. */
export function createBlockedCard({
  verdict,
  kind,
  theme,
  onReveal,
}: BlockedCardOptions): HTMLElement {
  const host = h('div', { 'data-nutriguard-ui': 'overlay', 'data-theme': theme });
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

  const revealButton = h('button', { class: 'reveal', type: 'button' }, `Show ${kind} anyway`);
  revealButton.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    onReveal();
  });

  const card = h(
    'div',
    { class: `card band-${band}`, role: 'group', 'aria-label': 'Content blocked by NutriGuard' },
    h(
      'div',
      { class: 'head' },
      shieldIcon(),
      h(
        'div',
        { class: 'heading' },
        h('div', { class: 'title' }, 'Content blocked'),
        h('div', { class: 'brand' }, 'NutriGuard'),
      ),
    ),
    h('p', { class: 'reason' }, verdict.reason),
    h(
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
    h(
      'div',
      { class: 'flags' },
      ...verdict.flags.map((flag) => h('span', { class: 'flag' }, RULE_LABELS[flag])),
    ),
    revealButton,
  );

  // The card itself must not trigger the post underneath (links, double-tap like).
  for (const type of ['click', 'dblclick'] as const) {
    card.addEventListener(type, (event) => event.stopPropagation());
  }
  trackPointer(card);

  shadow.append(shadowStyle(cardCss), h('div', { class: 'veil' }, card));
  return host;
}

/** Liquid-glass hover: specular highlight and rim light follow the pointer, card tilts gently. */
function trackPointer(card: HTMLElement): void {
  const set = (name: string, value: string) => card.style.setProperty(name, value);

  card.addEventListener('pointerenter', () => card.classList.add('is-active'));
  card.addEventListener('pointermove', (event) => {
    const rect = card.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    set('--mx', `${(x * 100).toFixed(1)}%`);
    set('--my', `${(y * 100).toFixed(1)}%`);
    set('--tilt-x', `${((0.5 - y) * MAX_TILT).toFixed(2)}deg`);
    set('--tilt-y', `${((x - 0.5) * MAX_TILT).toFixed(2)}deg`);
  });
  card.addEventListener('pointerleave', () => {
    card.classList.remove('is-active');
    set('--tilt-x', '0deg');
    set('--tilt-y', '0deg');
  });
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
