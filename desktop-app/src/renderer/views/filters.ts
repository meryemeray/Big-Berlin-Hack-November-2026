import {
  ACTION_OPTIONS,
  FILTER_CATEGORIES,
  PRESET_OPTIONS,
  SENSITIVITY_OPTIONS,
  type PresetId,
  toAppAction,
} from '../../core/categories.ts';
import {
  addTopic,
  applyPreset,
  removeTopic,
  NUTRI_GRADES,
  setAlwaysShowFollowing,
  setMaxGrade,
  setRule,
  setSensitivity,
  setTopicAction,
  type TopicAction,
} from '../../core/settings.ts';
import { helpLink, sectionHead, segmented } from '../components.ts';
import { h, uid } from '../dom.ts';
import { icon } from '../icons.ts';
import type { SettingsState } from '../state.ts';
import { HELP_ANCHORS } from './help.ts';
import type { Navigate, View } from './view.ts';

const CUSTOM_PRESET = {
  id: 'custom',
  title: 'Custom',
  description: 'Your own mix. Change any category below.',
} as const;

export function createFiltersView(state: SettingsState, navigate: Navigate): View {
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

  // ---- Nutri-Score limit ----------------------------------------------------
  const gradeHint = h('div', { class: 'row-desc' });
  const maxGrade = segmented({
    label: 'Show posts graded',
    options: NUTRI_GRADES.map((grade) => ({
      value: grade,
      label: grade === 'A' ? 'A' : `A–${grade}`,
    })),
    onChange: (grade) => void state.update({ diet: setMaxGrade(state.current.diet, grade) }),
  });

  // ---- People you follow ----------------------------------------------------
  const following = segmented({
    label: 'Always show posts from people I follow',
    options: [
      { value: 'on', label: 'On' },
      { value: 'off', label: 'Off' },
    ],
    onChange: (value) =>
      void state.update({ diet: setAlwaysShowFollowing(state.current.diet, value === 'on') }),
  });

  // ---- Your topics ----------------------------------------------------------
  const TOPIC_OPTIONS = ACTION_OPTIONS.filter(
    (option): option is (typeof ACTION_OPTIONS)[number] & { action: TopicAction } =>
      option.action !== 'allow',
  ).map(({ action, label }) => ({ value: action, label }));
  const topicInput = h('input', {
    class: 'input',
    type: 'text',
    placeholder: 'e.g. cat, crypto, climate change',
    'aria-label': 'Topic to hide',
    maxlength: 60,
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const topicError = h('p', { class: 'field-error', role: 'alert' });
  const topicForm = h(
    'form',
    { class: 'inline-form' },
    topicInput,
    h('button', { class: 'button', type: 'submit' }, icon('plus'), 'Add'),
  );
  topicForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = addTopic(state.current.diet, topicInput.value);
    if (!result.ok) {
      topicError.textContent = result.error;
      return;
    }
    topicError.textContent = '';
    topicInput.value = '';
    void state.update({ diet: result.diet });
  });
  const topicList = h('div', { class: 'topic-list', 'aria-label': 'Your topics', role: 'list' });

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
        'Nutri-Score',
        'Every post gets a grade from A (healthy) to E (harmful), like the label on food.',
      ),
      h(
        'div',
        { class: 'group', 'data-glass': true },
        h(
          'div',
          { class: 'row' },
          h(
            'div',
            { class: 'row-text' },
            h('div', { class: 'row-title' }, 'Show posts graded'),
            gradeHint,
          ),
          maxGrade.el,
        ),
      ),
    ),
    h(
      'section',
      { class: 'section' },
      sectionHead(
        'Categories',
        'Blur hides the post behind glass you can reveal, Remove takes it out of your feed.',
        helpLink('What do these mean?', navigate, HELP_ANCHORS.actions),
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
      sectionHead(
        'People you follow',
        'Their own posts skip the categories above. Your topics below still apply.',
      ),
      h(
        'div',
        { class: 'group', 'data-glass': true },
        h(
          'div',
          { class: 'row' },
          h(
            'div',
            { class: 'row-text' },
            h('div', { class: 'row-title' }, 'Always show posts from people I follow'),
            h(
              'div',
              { class: 'row-desc' },
              'Instagram: accounts you follow. LinkedIn: 1st-degree connections. ',
              'When On, their posts skip scanning for instant loading; turn Off if you follow lots of accounts and want them checked too. ',
              'Ads and suggested posts are always checked.',
            ),
          ),
          following.el,
        ),
      ),
    ),
    h(
      'section',
      { class: 'section' },
      sectionHead(
        'Your topics',
        'Anything else you don’t want to see. Found in captions, hashtags, image descriptions and what’s said in Reels.',
      ),
      h('div', { class: 'group', 'data-glass': true }, topicForm, topicError, topicList),
    ),
  );

  state.subscribe(({ diet }) => {
    for (const preset of presets) {
      preset.input.checked = preset.id === diet.preset;
      // "Custom" is a result of editing, not something you pick.
      if (preset.id === 'custom') preset.input.disabled = diet.preset !== 'custom';
    }
    for (const rule of rules) rule.control.set(toAppAction(diet.rules[rule.flag]));

    sensitivity.set(diet.minSeverityToEnforce);
    sensitivityHint.textContent =
      SENSITIVITY_OPTIONS.find((o) => o.level === diet.minSeverityToEnforce)?.hint ?? '';

    following.set(diet.alwaysShowFollowing ? 'on' : 'off');
    maxGrade.set(diet.maxGrade);
    const worse = NUTRI_GRADES.slice(NUTRI_GRADES.indexOf(diet.maxGrade) + 1);
    const followSuffix = diet.alwaysShowFollowing ? ' People you follow are always shown.' : '';
    gradeHint.textContent = worse.length
      ? `${worse.join(' and ').replace(/ and (?=.* and )/g, ', ')} ${worse.length === 1 ? 'is' : 'are'} blurred.${followSuffix}`
      : 'Every grade is shown; only the categories below apply.';
    topicList.replaceChildren(
      ...(diet.customTopics.length
        ? diet.customTopics.map(({ term, action }) => topicRow(term, action))
        : [h('p', { class: 'chips-empty' }, 'No topics yet. Try “cat”.')]),
    );
  });

  function topicRow(term: string, action: TopicAction): HTMLElement {
    const control = segmented({
      label: `${term}: what to do`,
      options: TOPIC_OPTIONS,
      className: 'actions',
      onChange: (next) =>
        void state.update({ diet: setTopicAction(state.current.diet, term, next) }),
    });
    control.set(action);
    const remove = h(
      'button',
      { type: 'button', class: 'chip-remove', 'aria-label': `Remove topic ${term}` },
      icon('close'),
    );
    remove.addEventListener('click', () => {
      void state.update({ diet: removeTopic(state.current.diet, term) });
      topicInput.focus();
    });
    return h(
      'div',
      { class: 'row topic-row', role: 'listitem', 'data-topic': term },
      h('div', { class: 'row-text' }, h('div', { class: 'row-title' }, term)),
      control.el,
      remove,
    );
  }

  return { id: 'filters', title: 'Content filters', icon: 'shield', el };
}
