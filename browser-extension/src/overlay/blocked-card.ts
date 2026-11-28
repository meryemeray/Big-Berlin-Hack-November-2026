import { clampScore, HEALTH_BAND_LABELS, healthBand, RULE_LABELS } from '../core/rules';
import type { PostKind, Verdict } from '../core/types';
import { h } from './h';
import cardCss from './blocked-card.css?inline';
import { shadowStyle } from './shadow-style';

export interface BlockedCardOptions {
  verdict: Verdict;
  kind: PostKind;
  onReveal: () => void;
}

/** Renders the "Content blocked" card into an isolated shadow root and returns its host. */
export function createBlockedCard({ verdict, kind, onReveal }: BlockedCardOptions): HTMLElement {
  const host = h('div', { 'data-nutriguard-ui': 'overlay' });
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
    { class: `card band-${band}`, role: 'alert' },
    h('div', { class: 'brand' }, 'NutriGuard'),
    h('div', { class: 'title' }, 'Content blocked'),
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
    h('p', { class: 'reason' }, verdict.reason),
    revealButton,
  );

  // Swallow clicks so the underlying post (links, double-tap like) is not triggered.
  card.addEventListener('click', (event) => event.stopPropagation());

  shadow.append(shadowStyle(cardCss), h('div', { class: 'backdrop' }, card));
  return host;
}
