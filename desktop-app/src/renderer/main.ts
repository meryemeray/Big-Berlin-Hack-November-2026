// Design tokens are shared with the browser extension so both look like one product.
import '../../../browser-extension/src/styles/tokens.css';
import './styles/app.css';
import type { NutriGuardApi } from '../core/api.ts';
import { mergeSettings } from '../core/settings.ts';
import { isLooser } from '../core/strict-mode.ts';
import { createSaveIndicator, trackGlassPointer } from './components.ts';
import { h } from './dom.ts';
import { icon } from './icons.ts';
import { createLockScreen, type LockScreen } from './lock-screen.ts';
import { LockState, ModelMonitor, type SaveGuard, SettingsState } from './state.ts';
import { createStepUpDialog } from './step-up.ts';
import { createFiltersView } from './views/filters.ts';
import { createHelpView } from './views/help.ts';
import { createModelView } from './views/model.ts';
import { createSecurityView } from './views/security.ts';
import type { Navigate, View } from './views/view.ts';
import { describeModel, isFineTunedModel } from '../core/models.ts';

const MODEL_POLL_MS = 5000;
/** Tell the main process about input at most this often (it locks after idle time). */
const ACTIVITY_PING_MS = 10_000;

/** The lock comes first: setup or password + code, then the app. */
async function start(root: HTMLElement): Promise<void> {
  const api = window.nutriguard;
  document.documentElement.dataset.platform = api.platform;
  const lock = new LockState(await api.lock.status());
  let screen: LockScreen | null = null;
  let appShown = false;

  // Logged-out privacy mode: reload the entire renderer on lock (idle, sleep, Lock now) so
  // sensitive mental-health/ED filter settings and custom topics are purged from DOM and JS memory,
  // while BridgeKeeper keeps applying those saved filters in the browser via the local bridge.
  lock.subscribe((status) => {
    if (appShown && status.phase !== 'unlocked') window.location.reload();
  });
  api.lock.onChange((status) => {
    lock.set(status);
    screen?.update(status);
  });
  trackActivity(api, lock);
  trackGlassPointer(root);

  const open = () => {
    if (appShown) return;
    appShown = true;
    screen = null;
    void boot(root, api, lock);
  };

  if (lock.current.phase === 'unlocked') {
    open();
    return;
  }
  screen = createLockScreen(api, lock.current, (status) => {
    lock.set(status);
    open();
  });
  root.replaceChildren(screen.el);
}

function trackActivity(api: NutriGuardApi, lock: LockState): void {
  let last = 0;
  const ping = () => {
    const every = Math.min(ACTIVITY_PING_MS, (lock.current.idleLockSeconds * 1000) / 4);
    const now = Date.now();
    if (now - last < every) return;
    last = now;
    api.lock.activity();
  };
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const) {
    window.addEventListener(type, ping, { capture: true, passive: true });
  }
}

async function boot(root: HTMLElement, api: NutriGuardApi, lock: LockState): Promise<void> {
  const stepUp = createStepUpDialog(api, (status) => lock.set(status));

  // Strict mode: loosening a filter or changing bridgeUrl needs a fresh code first.
  const guard: SaveGuard = async (current, patch) => {
    if (!lock.current.strictMode) return true;
    const next = mergeSettings(current, patch);
    const looser = isLooser(current.diet, next.diet);
    const changedBridge = next.model.bridgeUrl !== current.model.bridgeUrl;
    if (!looser && !changedBridge) return true;
    const fresh = await api.lock.status();
    lock.set(fresh);
    if (fresh.stepUpSecondsLeft > 0) return true;
    return stepUp.request(
      changedBridge
        ? 'Strict mode is on. Changing the bridge address needs a fresh code.'
        : 'Strict mode is on. Loosening a filter needs a fresh code.',
    );
  };

  const ensureStrictModelSwitch = async (): Promise<boolean> => {
    if (!lock.current.strictMode) return true;
    const fresh = await api.lock.status();
    lock.set(fresh);
    if (fresh.stepUpSecondsLeft > 0) return true;
    return stepUp.request(
      'Strict mode is on. Switching away from the fine-tuned model needs a fresh code.',
    );
  };

  const saveState = createSaveIndicator();
  const settings = new SettingsState(
    api,
    await api.settings.get(),
    (ok) => (ok ? saveState.saved() : saveState.failed()),
    guard,
  );
  const monitor = new ModelMonitor(api);
  const navigate: Navigate = (id, anchor) => show(id, anchor);
  const filters = createFiltersView(settings, navigate);
  const views: View[] = [
    filters,
    createModelView(settings, monitor, ensureStrictModelSwitch),
    createSecurityView(api, lock, stepUp, navigate),
    createHelpView(navigate),
  ];

  const strictNote = h(
    'p',
    { class: 'strict-note', role: 'note' },
    icon('lock'),
    'Strict mode is on: loosening a filter asks for a fresh code.',
  );
  filters.el.insertBefore(strictNote, filters.el.children[1] ?? null);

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

  const lockButton = h(
    'button',
    { class: 'nav-item sidebar-lock', type: 'button' },
    icon('lock'),
    h('span', {}, 'Lock NutriGuard'),
  );
  lockButton.addEventListener('click', () => {
    void api.lock
      .lockNow()
      .then((result) => lock.set(result.status))
      .catch(() => undefined);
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
        { class: 'brand-text' },
        h('div', { class: 'brand-name' }, 'NutriGuard'),
        h('div', { class: 'brand-sub' }, 'On-device feed guard'),
      ),
    ),
    h('nav', { class: 'nav', 'aria-label': 'Sections' }, navButtons),
    lockButton,
    statusButton,
  );

  lock.subscribe((status) => {
    lockButton.hidden = !status.configured;
    strictNote.hidden = !status.strictMode;
  });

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
    for (const view of views) {
      const nextHidden = view.id !== id;
      if (nextHidden && !view.el.hidden) view.onHide?.();
      view.el.hidden = nextHidden;
    }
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

  root.replaceChildren(sidebar, content, stepUp.el);
  show(views[0]?.id ?? '');
  monitor.start(MODEL_POLL_MS);
}

const root = document.getElementById('app');
if (root) void start(root);
