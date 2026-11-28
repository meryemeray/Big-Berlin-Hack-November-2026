import { renderPostCard } from '../components/post-card.ts';
import {
  ACTION_OPTIONS,
  DEMO_POSTS,
  FILTER_CATEGORIES,
  PRESET_OPTIONS,
  evaluatePostAction,
  type AppAction,
  type FilterFlag,
  type PresetId,
} from '../data/content.ts';
import { h } from '../lib/dom.ts';

export function createPlaygroundSection(): HTMLElement {
  let activePreset: PresetId | 'custom' = 'balanced';
  let rules: Record<FilterFlag, AppAction> = { ...PRESET_OPTIONS[0].rules };
  const revealed = new Set<string>();

  const feedPosts = DEMO_POSTS.filter((p) => p.id !== 'demo-benign-psa').concat(
    DEMO_POSTS.filter((p) => p.id === 'demo-benign-psa'),
  );

  const presetButtons = PRESET_OPTIONS.map((preset) => {
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'preset-btn',
        'aria-pressed': String(preset.id === activePreset),
      },
      h('span', { class: 'preset-name' }, preset.title),
      h('span', { class: 'preset-desc' }, preset.description),
    );
    btn.addEventListener('click', () => {
      activePreset = preset.id;
      rules = { ...preset.rules };
      revealed.clear();
      syncAll();
    });
    return { id: preset.id, btn };
  });

  const ruleControls = FILTER_CATEGORIES.map((category) => {
    const group = h('div', {
      class: 'segmented',
      role: 'group',
      'aria-label': `${category.title} action`,
    });
    const buttons = ACTION_OPTIONS.map(({ action, label }) => {
      const btn = h(
        'button',
        {
          type: 'button',
          'aria-pressed': String(rules[category.flag] === action),
        },
        label,
      );
      btn.addEventListener('click', () => {
        rules = { ...rules, [category.flag]: action };
        activePreset = matchPreset(rules);
        revealed.clear();
        syncAll();
      });
      return { action, btn };
    });
    group.append(...buttons.map((b) => b.btn));

    const row = h(
      'div',
      { class: 'filter-row' },
      h('span', { class: 'filter-label' }, category.shortTitle),
      group,
    );
    return { flag: category.flag, buttons, row };
  });

  const summaryStats = h('div', { class: 'summary-stats tabular' });
  const resetBtn = h('button', { type: 'button', class: 'btn btn-sm' }, 'Reset Balanced');
  resetBtn.addEventListener('click', () => {
    activePreset = 'balanced';
    rules = { ...PRESET_OPTIONS[0].rules };
    revealed.clear();
    syncAll();
  });

  const feedList = h('div', { class: 'feed-column', 'aria-live': 'polite' });
  const presetTag = h('span', { class: 'badge-soft' }, 'Balanced');

  function matchPreset(current: Record<FilterFlag, AppAction>): PresetId | 'custom' {
    for (const preset of PRESET_OPTIONS) {
      const allEqual = FILTER_CATEGORIES.every((c) => preset.rules[c.flag] === current[c.flag]);
      if (allEqual) return preset.id;
    }
    return 'custom';
  }

  function syncAll(): void {
    presetTag.textContent =
      activePreset === 'custom'
        ? 'Custom'
        : (PRESET_OPTIONS.find((p) => p.id === activePreset)?.title ?? 'Balanced');

    for (const item of presetButtons) {
      item.btn.setAttribute('aria-pressed', String(item.id === activePreset));
    }

    for (const ctrl of ruleControls) {
      const current = rules[ctrl.flag];
      for (const b of ctrl.buttons) {
        b.btn.setAttribute('aria-pressed', String(b.action === current));
      }
    }

    let blurredCount = 0;
    let removedCount = 0;
    let shownCount = 0;

    const cards = feedPosts.map((post) => {
      const action = evaluatePostAction(post, rules);
      if (action === 'blur' && !revealed.has(post.id)) blurredCount += 1;
      else if (action === 'skip' && !revealed.has(post.id)) removedCount += 1;
      else shownCount += 1;

      return renderPostCard({
        post,
        action,
        revealed: revealed.has(post.id),
        onToggleReveal: () => {
          if (revealed.has(post.id)) revealed.delete(post.id);
          else revealed.add(post.id);
          syncAll();
        },
      });
    });

    summaryStats.replaceChildren(
      h('span', {}, h('strong', {}, String(blurredCount)), ' blurred'),
      h('span', {}, h('strong', {}, String(removedCount)), ' removed'),
      h('span', {}, h('strong', {}, String(shownCount)), ' shown'),
      h('span', {}, '· ', h('strong', {}, '0 B'), ' cloud'),
    );

    feedList.replaceChildren(...cards);
  }

  syncAll();

  return h(
    'section',
    { class: 'section section-divider', id: 'playground' },
    h(
      'div',
      { class: 'container' },
      h(
        'div',
        { class: 'section-head' },
        h('span', { class: 'eyebrow' }, 'Interactive Digital Diet'),
        h('h2', { class: 'section-title' }, 'You set the boundaries. Rules re-apply in <0.1 ms.'),
        h(
          'p',
          { class: 'section-lead' },
          'Perception is decoupled from policy: the on-device model scores a post once, and your desktop filter rules switch between Show, Blur, and Remove instantaneously—with zero retraining and zero false positives on supportive recovery or scam-warning posts.',
        ),
      ),
      h(
        'div',
        { class: 'playground-grid' },
        h(
          'aside',
          { class: 'controls-panel', 'aria-label': 'Digital Diet controls' },
          h(
            'div',
            { class: 'card panel-block', 'data-glass': true },
            h(
              'div',
              { class: 'panel-title-row' },
              h('h3', { class: 'panel-title' }, 'Presets'),
              presetTag,
            ),
            h('p', { class: 'panel-sub' }, 'Same presets and taxonomy as NutriGuard Desktop.'),
            h('div', { class: 'preset-grid' }, presetButtons.map((p) => p.btn)),
          ),
          h(
            'div',
            { class: 'card panel-block', 'data-glass': true },
            h('h3', { class: 'panel-title' }, 'Per-category controls'),
            h(
              'p',
              { class: 'panel-sub' },
              'Blur hides behind glass you can reveal; Remove collapses out of the feed.',
            ),
            h('div', { class: 'filter-rows' }, ruleControls.map((r) => r.row)),
          ),
        ),
        h(
          'div',
          { class: 'feed-column' },
          h('div', { class: 'feed-summary-bar' }, summaryStats, resetBtn),
          feedList,
        ),
      ),
    ),
  );
}
