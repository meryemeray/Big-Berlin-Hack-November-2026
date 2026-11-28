import {
  ACTION_OPTIONS,
  FILTER_CATEGORIES,
  PRESET_OPTIONS,
  SENSITIVITY_OPTIONS,
  type PresetId,
} from '../../core/categories.ts';
import {
  addTrustedAccount,
  applyPreset,
  removeTrustedAccount,
  setRule,
  setSensitivity,
} from '../../core/settings.ts';
import { segmented } from '../components.ts';
import { h, uid } from '../dom.ts';
import { icon } from '../icons.ts';
import type { SettingsState } from '../state.ts';
import type { View } from './view.ts';

const CUSTOM_PRESET = {
  id: 'custom',
  title: 'Custom',
  description: 'Your own mix. Change any category below.',
} as const;

export function createFiltersView(state: SettingsState): View {
  // ---- Presets --------------------------------------------------------------
  const presetName = uid('preset');
  const presets = [...PRESET_OPTIONS, CUSTOM_PRESET].map((option) => {
    const input = h('input', {
      type: 'radio',
      name: presetName,
      value: option.id,
      class: 'visually-hidden',
    });
    input.addEventListener('change', () => {
      if (!input.checked || option.id === 'custom') return;
      void state.update({ diet: applyPreset(state.current.diet, option.id as PresetId) });
    });
    const card = h(
      'label',
      { class: `preset${option.id === 'custom' ? ' is-custom' : ''}`, 'data-glass': true },
      input,
      icon('check', 'icon preset-check'),
      h('span', { class: 'preset-title' }, option.title),
      h('span', { class: 'preset-desc' }, option.description),
    );
    return { id: option.id, input, card };
  });

  // ---- Categories -----------------------------------------------------------
  const rules = FILTER_CATEGORIES.map((category) => {
    const control = segmented({
      label: `${category.title}: what to do`,
      options: ACTION_OPTIONS.map(({ action, label }) => ({ value: action, label })),
      className: 'actions',
      onChange: (action) =>
        void state.update({ diet: setRule(state.current.diet, category.flag, action) }),
    });
    const row = h(
      'div',
      { class: 'row', 'data-flag': category.flag },
      h(
        'div',
        { class: 'row-text' },
        h('div', { class: 'row-title' }, category.title),
        h('div', { class: 'row-desc' }, category.description),
      ),
      control.el,
    );
    return { flag: category.flag, control, row };
  });

  // ---- Sensitivity ----------------------------------------------------------
  const sensitivityHint = h('div', { class: 'row-desc' });
  const sensitivity = segmented({
    label: 'Sensitivity',
    options: SENSITIVITY_OPTIONS.map(({ level, label }) => ({ value: level, label })),
    onChange: (level) => void state.update({ diet: setSensitivity(state.current.diet, level) }),
  });

  // ---- Trusted accounts -----------------------------------------------------
  const accountInput = h('input', {
    class: 'input',
    type: 'text',
    placeholder: '@handle or LinkedIn name',
    'aria-label': 'Account to trust',
    maxlength: 80,
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const accountError = h('p', { class: 'field-error', role: 'alert' });
  const accountForm = h(
    'form',
    { class: 'inline-form' },
    accountInput,
    h('button', { class: 'button', type: 'submit' }, icon('plus'), 'Add'),
  );
  accountForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = addTrustedAccount(state.current.diet, accountInput.value);
    if (!result.ok) {
      accountError.textContent = result.error;
      return;
    }
    accountError.textContent = '';
    accountInput.value = '';
    void state.update({ diet: result.diet });
  });
  const accountList = h('ul', { class: 'chips', 'aria-label': 'Trusted accounts' });

  const el = h(
    'section',
    { class: 'page', 'aria-labelledby': 'page-title' },
    h(
      'p',
      { class: 'page-intro' },
      'Choose what you don’t want to see on Instagram and LinkedIn. ',
      'Your choices stay on this device.',
    ),
    h(
      'section',
      { class: 'section' },
      sectionHead('Preset', 'Start from a preset, then fine-tune any category.'),
      h(
        'div',
        { class: 'preset-grid' },
        presets.map((p) => p.card),
      ),
    ),
    h(
      'section',
      { class: 'section' },
      sectionHead(
        'Categories',
        'Warn adds a label, Blur hides the post behind glass you can reveal, Remove takes it out of your feed.',
      ),
      h(
        'div',
        { class: 'group', 'data-glass': true },
        rules.map((r) => r.row),
      ),
    ),
    h(
      'section',
      { class: 'section' },
      sectionHead('Sensitivity', 'How sure and how severe a match must be before a rule applies.'),
      h(
        'div',
        { class: 'group', 'data-glass': true },
        h(
          'div',
          { class: 'row' },
          h(
            'div',
            { class: 'row-text' },
            h('div', { class: 'row-title' }, 'Act on'),
            sensitivityHint,
          ),
          sensitivity.el,
        ),
      ),
    ),
    h(
      'section',
      { class: 'section' },
      sectionHead('Trusted accounts', 'Posts from these accounts are always shown.'),
      h('div', { class: 'group', 'data-glass': true }, accountForm, accountError, accountList),
    ),
  );

  state.subscribe(({ diet }) => {
    for (const preset of presets) {
      preset.input.checked = preset.id === diet.preset;
      // "Custom" is a result of editing, not something you pick.
      if (preset.id === 'custom') preset.input.disabled = diet.preset !== 'custom';
    }
    for (const rule of rules) rule.control.set(diet.rules[rule.flag]);

    sensitivity.set(diet.minSeverityToEnforce);
    sensitivityHint.textContent =
      SENSITIVITY_OPTIONS.find((o) => o.level === diet.minSeverityToEnforce)?.hint ?? '';

    accountList.replaceChildren(
      ...(diet.allowlistedAuthors.length
        ? diet.allowlistedAuthors.map((account) => trustedChip(account))
        : [h('li', { class: 'chips-empty' }, 'No trusted accounts yet.')]),
    );
  });

  function trustedChip(account: string): HTMLElement {
    const remove = h(
      'button',
      { type: 'button', class: 'chip-remove', 'aria-label': `Stop trusting ${account}` },
      icon('close'),
    );
    remove.addEventListener('click', () => {
      void state.update({ diet: removeTrustedAccount(state.current.diet, account) });
      accountInput.focus();
    });
    return h('li', { class: 'chip' }, h('span', {}, account), remove);
  }

  return { id: 'filters', title: 'Content filters', icon: 'shield', el };
}

export function sectionHead(title: string, description?: string): HTMLElement {
  return h(
    'div',
    { class: 'section-head' },
    h('h2', { class: 'section-title' }, title),
    description ? h('p', { class: 'section-desc' }, description) : null,
  );
}
