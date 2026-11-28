import { h, uid } from './dom.ts';
import { icon } from './icons.ts';
import type { Navigate } from './views/view.ts';

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: string;
}

export interface Segmented<T extends string | number> {
  el: HTMLElement;
  set(value: T): void;
}

/**
 * Segmented control built from real radio inputs, so arrow keys and screen readers
 * work out of the box. Same look as the extension popup's Blur / Destroy switch.
 */
export function segmented<T extends string | number>(opts: {
  label: string;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}): Segmented<T> {
  const name = uid('seg');
  const inputs = opts.options.map((option) => {
    const input = h('input', { type: 'radio', name, value: String(option.value) });
    input.addEventListener('change', () => {
      if (input.checked) opts.onChange(option.value);
    });
    return { input, option };
  });

  const el = h(
    'div',
    {
      class: `segmented ${opts.className ?? ''}`.trim(),
      role: 'radiogroup',
      'aria-label': opts.label,
    },
    inputs.map(({ input, option }) => h('label', {}, input, h('span', {}, option.label))),
  );

  return {
    el,
    set(value) {
      for (const { input, option } of inputs) input.checked = option.value === value;
    },
  };
}

/** "Saved" / "Couldn't save" note in the top bar. */
export function createSaveIndicator(): {
  el: HTMLElement;
  saved(): void;
  failed(): void;
} {
  const el = h('span', { class: 'save-state', role: 'status', 'aria-live': 'polite' });
  let timer: number | undefined;
  const show = (text: string, state: string) => {
    window.clearTimeout(timer);
    el.textContent = text;
    el.dataset.state = state;
    timer = window.setTimeout(() => {
      el.dataset.state = 'idle';
    }, 1600);
  };
  return {
    el,
    saved: () => show('Saved', 'saved'),
    failed: () => show('Couldn’t save', 'error'),
  };
}

/**
 * The subtle glass highlight from the extension overlay: a soft light that follows the
 * pointer across any element marked `data-glass`.
 */
export function trackGlassPointer(root: HTMLElement): void {
  let active: HTMLElement | null = null;
  root.addEventListener('pointermove', (event) => {
    const target = (event.target as Element | null)?.closest<HTMLElement>('[data-glass]') ?? null;
    if (active && active !== target) active.classList.remove('is-lit');
    active = target;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    target.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    target.style.setProperty('--my', `${event.clientY - rect.top}px`);
    target.classList.add('is-lit');
  });
  root.addEventListener('pointerleave', () => {
    active?.classList.remove('is-lit');
    active = null;
  });
}

export function sectionHead(
  title: string,
  description?: string,
  action?: HTMLElement,
): HTMLElement {
  return h(
    'div',
    { class: 'section-head' },
    h('div', { class: 'section-title-row' }, h('h2', { class: 'section-title' }, title), action),
    description ? h('p', { class: 'section-desc' }, description) : null,
  );
}

/** Small "What do these mean?" style link to a part of the Help page. */
export function helpLink(label: string, navigate: Navigate, anchor: string): HTMLElement {
  const link = h('button', { class: 'help-link', type: 'button' }, icon('help'), label);
  link.addEventListener('click', () => navigate('help', anchor));
  return link;
}
