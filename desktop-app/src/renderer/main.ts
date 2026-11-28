// Design tokens are shared with the browser extension so both look like one product.
import '../../../browser-extension/src/styles/tokens.css';
import './styles/app.css';
import { createSaveIndicator, trackGlassPointer } from './components.ts';
import { h } from './dom.ts';
import { icon } from './icons.ts';
import { ModelMonitor, SettingsState } from './state.ts';
import { createFiltersView } from './views/filters.ts';
import { createHelpView } from './views/help.ts';
import { createModelView } from './views/model.ts';
import type { Navigate, View } from './views/view.ts';
import { describeModel, isFineTunedModel } from '../core/models.ts';

const MODEL_POLL_MS = 5000;

async function boot(root: HTMLElement): Promise<void> {
  const api = window.nutriguard;
  document.documentElement.dataset.platform = api.platform;

  const saveState = createSaveIndicator();
  const settings = new SettingsState(api, await api.settings.get(), (ok) =>
    ok ? saveState.saved() : saveState.failed(),
  );
  const monitor = new ModelMonitor(api);
  const navigate: Navigate = (id, anchor) => show(id, anchor);
  const views: View[] = [
    createFiltersView(settings, navigate),
    createModelView(settings, monitor),
    createHelpView(navigate),
  ];

  // ---- Sidebar ----------------------------------------------------------------
  const navButtons = views.map((view) => {
    const button = h(
      'button',
      { class: 'nav-item', type: 'button', 'data-view': view.id },
      icon(view.icon),
      h('span', {}, view.title),
    );
    button.addEventListener('click', () => show(view.id));
    return button;
  });

  const statusDot = h('span', { class: 'dot', 'aria-hidden': 'true' });
  const statusTitle = h('span', { class: 'sidebar-status-title' });
  const statusDetail = h('span', { class: 'sidebar-status-detail' });
  const statusButton = h(
    'button',
    { class: 'sidebar-status', type: 'button', title: 'Open Local model' },
    statusDot,
    h('span', { class: 'sidebar-status-text' }, statusTitle, statusDetail),
  );
  statusButton.addEventListener('click', () => show('model'));

  const sidebar = h(
    'aside',
    { class: 'sidebar' },
    h(
      'div',
      { class: 'brand' },
      h('div', { class: 'logo', 'aria-hidden': 'true' }, icon('shield', 'icon logo-icon')),
      h(
        'div',
        {},
        h('div', { class: 'brand-name' }, 'NutriGuard'),
        h('div', { class: 'brand-sub' }, 'On-device feed guard'),
      ),
    ),
    h('nav', { class: 'nav', 'aria-label': 'Sections' }, navButtons),
    statusButton,
  );

  // ---- Content ----------------------------------------------------------------
  const title = h('h1', { class: 'topbar-title', id: 'page-title' });
  const content = h(
    'main',
    { class: 'content' },
    h('header', { class: 'topbar' }, title, saveState.el),
    views.map((view) => view.el),
  );
  content.addEventListener('scroll', () => {
    content.classList.toggle('is-scrolled', content.scrollTop > 4);
  });

  function show(id: string, anchor?: string): void {
    for (const view of views) view.el.hidden = view.id !== id;
    for (const button of navButtons) {
      if (button.dataset.view === id) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    title.textContent = views.find((view) => view.id === id)?.title ?? '';
    const target = anchor ? document.getElementById(anchor) : null;
    if (target) target.scrollIntoView({ block: 'start' });
    else content.scrollTop = 0;
  }

  api.onShowHelp(() => show('help'));

  monitor.subscribe((state) => {
    statusDot.dataset.state =
      state === null
        ? 'checking'
        : state.ok
          ? isFineTunedModel(state.data.activeModel)
            ? 'ok'
            : 'warn'
          : 'down';
    statusTitle.textContent =
      state === null ? 'Checking model…' : state.ok ? 'Model connected' : 'Model offline';
    statusDetail.textContent = state?.ok
      ? describeModel(state.data.activeModel).label
      : state
        ? 'Open to connect'
        : '';
  });

  root.replaceChildren(sidebar, content);
  trackGlassPointer(root);
  show(views[0]?.id ?? '');
  monitor.start(MODEL_POLL_MS);
}

const root = document.getElementById('app');
if (root) void boot(root);
