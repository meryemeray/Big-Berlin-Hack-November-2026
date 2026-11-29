import {
  MAX_TEST_TEXT,
  type ModelDownloadProgress,
  type ModelStatus,
  type TestVerdict,
} from '../../core/api.ts';
import { BRIDGE_START_COMMAND, parseBridgeUrl } from '../../core/bridge-url.ts';
import { actionOutcome } from '../../core/categories.ts';
import { gradeBand, gradeFromHealth, NUTRI_SCALE } from '../../core/health.ts';
import {
  describeModel,
  FINE_TUNED_MODEL_ID,
  isFineTunedModel,
  isOlderFineTunedModel,
  isUninstallableModel,
} from '../../core/models.ts';
import { sectionHead } from '../components.ts';
import { h, uid } from '../dom.ts';
import { icon } from '../icons.ts';
import type { NutriGrade } from '../../../../shared/contracts.ts';
import type { ModelMonitor, ModelState, SettingsState } from '../state.ts';
import type { View } from './view.ts';

const DEVICE_NAMES: Record<string, string> = {
  mps: 'Apple GPU (Metal)',
  cuda: 'NVIDIA GPU',
  cpu: 'CPU',
  loading: 'loading…',
};

/** Anchor for links to the test box, e.g. from Help. */
export const TRY_SECTION_ID = 'try-filters';

/** Phrased to hit the bridge's built-in rules, so the demo works without a trained model. */
const SAMPLES = [
  {
    label: 'Political rage bait',
    text: 'These corrupt traitors in parliament are destroying our country on purpose. Share before they censor this!',
  },
  {
    label: 'Crypto scam',
    text: 'My arbitrage bot pays guaranteed returns of 20% a week. DM me PROFIT to join before spots run out.',
  },
  {
    label: 'Fake urgency',
    text: 'Only 2 left! 47 people viewing now. The timer ends in 04:59, then this deal is gone forever.',
  },
  {
    label: 'Wholesome',
    text: 'Sunday hike with the team. Fresh air, good coffee and not a single email.',
  },
];

export function createModelView(
  settings: SettingsState,
  monitor: ModelMonitor,
  ensureStrictModelSwitch?: () => Promise<boolean>,
): View {
  // ---- Connection -----------------------------------------------------------
  const statusDot = h('span', { class: 'dot', 'aria-hidden': 'true' });
  const statusTitle = h('div', { class: 'row-title' });
  const statusDetail = h('div', { class: 'row-desc' });
  const recheck = h('button', { class: 'button', type: 'button' }, icon('refresh'), 'Check again');
  recheck.addEventListener('click', () => void monitor.refresh());

  const addressId = uid('address');
  const addressInput = h('input', {
    id: addressId,
    class: 'input mono',
    type: 'text',
    autocomplete: 'off',
    spellcheck: 'false',
    maxlength: 120,
  });
  const addressError = h('p', { class: 'field-error', role: 'alert' });
  const addressForm = h(
    'form',
    { class: 'inline-form' },
    h('label', { class: 'inline-label', for: addressId }, 'Address'),
    addressInput,
    h('button', { class: 'button', type: 'submit' }, 'Connect'),
  );
  addressForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const bridgeUrl = parseBridgeUrl(addressInput.value);
    if (!bridgeUrl) {
      addressError.textContent =
        'Use a local address like http://127.0.0.1:8787. The model never runs off this device.';
      return;
    }
    addressError.textContent = '';
    addressInput.value = bridgeUrl;
    void settings.update({ model: { bridgeUrl } }).then(() => monitor.refresh());
  });

  const startHint = h(
    'p',
    { class: 'hint-row' },
    'Start it from the repo root with ',
    h('code', { class: 'code' }, BRIDGE_START_COMMAND),
  );

  // ---- Models ---------------------------------------------------------------
  const untunedWarning = h(
    'div',
    { class: 'model-warning', role: 'status', hidden: true },
    icon('alert'),
    h(
      'p',
      { class: 'model-warning-text' },
      'No post-trained model active — running fast rules / untuned base model (higher false positives on satire & nuanced posts). Select or download our fine-tuned LFM2.5-350M below.',
    ),
  );

  const modelName = uid('model');
  const modelList = h('div', {
    class: 'group',
    'data-glass': true,
    role: 'radiogroup',
    'aria-label': 'Active model',
  });
  const modelError = h('p', { class: 'field-error', role: 'alert' });
  let renderedModels = '';
  let isDownloading = false;
  let uninstallingId: string | null = null;
  let confirmUninstallId: string | null = null;
  let confirmTimer: ReturnType<typeof setTimeout> | null = null;

  const downloadDesc = h(
    'div',
    { class: 'row-desc', 'aria-live': 'polite' },
    'Downloads our fine-tuned 4-bit GGUF and imports it into Ollama locally.',
  );
  const downloadBtn = h(
    'button',
    { class: 'button primary', type: 'button' },
    icon('download'),
    'Download Fine-Tuned LFM2.5-350M v7 (219 MB)',
  );
  const downloadFill = h('div', { class: 'meter-fill' });
  const downloadMeter = h(
    'div',
    {
      class: 'meter',
      role: 'progressbar',
      'aria-label': 'Model download progress',
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      'aria-valuenow': 0,
    },
    downloadFill,
  );
  const downloadProgress = h('div', { class: 'download-progress', hidden: true }, downloadMeter);
  const downloadError = h('p', { class: 'field-error', role: 'alert' });
  const downloadGroup = h(
    'div',
    { class: 'group download-group', 'data-glass': true, hidden: true },
    h(
      'div',
      { class: 'row' },
      h(
        'div',
        { class: 'row-text' },
        h('div', { class: 'row-title' }, 'Fine-tuned LFM2.5-350M'),
        downloadDesc,
      ),
      downloadBtn,
    ),
    downloadProgress,
    downloadError,
  );

  function applyDownloadProgress(progress: ModelDownloadProgress): void {
    downloadDesc.textContent = progress.message;
    if (progress.phase === 'downloading') {
      const pct = Math.min(100, Math.max(0, Math.round(progress.percent ?? 0)));
      downloadProgress.hidden = false;
      delete downloadProgress.dataset.indeterminate;
      downloadFill.style.width = `${pct}%`;
      downloadMeter.setAttribute('aria-valuenow', String(pct));
    } else if (progress.phase === 'importing' || progress.phase === 'switching') {
      downloadProgress.hidden = false;
      downloadProgress.dataset.indeterminate = 'true';
    } else if (progress.phase === 'ready') {
      downloadProgress.hidden = false;
      delete downloadProgress.dataset.indeterminate;
      downloadFill.style.width = '100%';
      downloadMeter.setAttribute('aria-valuenow', '100');
    } else {
      downloadProgress.hidden = true;
      delete downloadProgress.dataset.indeterminate;
    }
  }

  window.nutriguard.model.onDownloadProgress(applyDownloadProgress);
  downloadBtn.addEventListener('click', () => void downloadFineTuned());

  const modelHead = sectionHead('Model', 'Models installed on this computer.');
  const modelDesc = modelHead.querySelector('.section-desc') ?? h('p');
  const clearCache = h('button', { class: 'button', type: 'button' }, 'Clear cache');
  clearCache.addEventListener(
    'click',
    () => void monitor.run(() => window.nutriguard.model.clearCache()),
  );
  const cacheText = h('div', { class: 'row-desc' });

  // ---- Try it ---------------------------------------------------------------
  const sample = h('textarea', {
    class: 'input',
    rows: 4,
    maxlength: MAX_TEST_TEXT,
    placeholder: 'Paste a post to see what Sift would do with it.',
    'aria-label': 'Post to test',
  });
  const run = h('button', { class: 'button primary', type: 'button' }, icon('spark'), 'Check post');
  const tryError = h('p', { class: 'field-error', role: 'alert' });
  const verdictBox = h('div', { class: 'verdict-slot', 'aria-live': 'polite' });
  const samples = SAMPLES.map(({ label, text }) => {
    const chip = h('button', { class: 'sample', type: 'button' }, label);
    chip.addEventListener('click', () => {
      sample.value = text;
      void check();
    });
    return chip;
  });

  async function check(): Promise<void> {
    const text = sample.value.trim();
    if (!text) {
      tryError.textContent = 'Paste a post or pick a sample first.';
      return;
    }
    tryError.textContent = '';
    run.disabled = true;
    verdictBox.dataset.busy = 'true';
    try {
      const result = await window.nutriguard.model.test(text);
      if (result.ok) {
        verdictBox.replaceChildren(renderVerdict(result.data));
        void monitor.refresh(); // the bridge cached the post: update the count
      } else {
        verdictBox.replaceChildren();
        tryError.textContent = result.error;
      }
    } finally {
      run.disabled = !monitor.state?.ok;
      delete verdictBox.dataset.busy;
    }
  }
  run.addEventListener('click', () => void check());
  sample.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void check();
  });

  const el = h(
    'section',
    { class: 'page', 'aria-labelledby': 'page-title' },
    h(
      'p',
      { class: 'page-intro' },
      'Sift classifies posts with a small model on this computer. ',
      'Nothing you scroll past is sent to the cloud.',
    ),
    h(
      'section',
      { class: 'section' },
      sectionHead('Connection', 'The local bridge that serves the model.'),
      h(
        'div',
        { class: 'group', 'data-glass': true },
        h(
          'div',
          { class: 'row' },
          statusDot,
          h('div', { class: 'row-text' }, statusTitle, statusDetail),
          recheck,
        ),
        addressForm,
        addressError,
        startHint,
      ),
    ),
    h(
      'section',
      { class: 'section' },
      modelHead,
      untunedWarning,
      modelList,
      downloadGroup,
      modelError,
      h(
        'div',
        { class: 'group cache-group', 'data-glass': true },
        h(
          'div',
          { class: 'row' },
          h(
            'div',
            { class: 'row-text' },
            h('div', { class: 'row-title' }, 'Cached results'),
            cacheText,
          ),
          clearCache,
        ),
      ),
    ),
    h(
      'section',
      { class: 'section', id: TRY_SECTION_ID },
      sectionHead('Try your filters', 'Runs a post through the model with your current filters.'),
      h(
        'div',
        { class: 'group try', 'data-glass': true },
        sample,
        h('div', { class: 'try-actions' }, h('div', { class: 'samples' }, samples), run),
        tryError,
        verdictBox,
      ),
    ),
  );

  const cacheGroup = el.querySelector<HTMLElement>('.cache-group') ?? h('div');

  settings.subscribe(({ model }) => {
    if (document.activeElement !== addressInput) addressInput.value = model.bridgeUrl;
  });

  monitor.subscribe((state) => {
    renderStatus(state);
    renderModels(state);
  });

  function renderStatus(state: ModelState): void {
    statusDot.dataset.state =
      state === null
        ? 'checking'
        : state.ok
          ? isFineTunedModel(state.data.activeModel)
            ? 'ok'
            : 'warn'
          : 'down';
    untunedWarning.hidden = !(state?.ok && !isFineTunedModel(state.data.activeModel));
    startHint.hidden = state === null || state.ok;
    clearCache.disabled = !state?.ok;
    run.disabled = !state?.ok;
    if (state === null) {
      statusTitle.textContent = 'Checking…';
      statusDetail.textContent = '';
      cacheText.textContent = '';
    } else if (state.ok) {
      const { activeModel, backend, cacheSize, kind } = state.data;
      const label = describeModel(activeModel).label;
      const deviceLabel = Object.hasOwn(DEVICE_NAMES, backend) ? DEVICE_NAMES[backend] : backend;
      statusTitle.textContent = 'Connected';
      statusDetail.textContent =
        kind === 'slm' ? `${label} · runs on ${deviceLabel}` : `${label} · ${backend} backend`;
      cacheGroup.hidden = cacheSize === null;
      if (cacheSize !== null) {
        cacheText.textContent = `${cacheSize} ${cacheSize === 1 ? 'post' : 'posts'} classified and remembered`;
      }
    } else {
      statusTitle.textContent = 'Not reachable';
      statusDetail.textContent = state.error;
      cacheGroup.hidden = false;
      cacheText.textContent = 'Connect to the bridge first.';
    }
  }

  function updateDownloadVisibility(status: ModelStatus | null): void {
    // Offered until the latest fine-tuned model is installed, even if an older release is,
    // unless you're running another fine-tuned model on purpose (e.g. the 1.2B).
    const needsDownload =
      status?.kind === 'registry' &&
      !status.availableModels.includes(FINE_TUNED_MODEL_ID) &&
      (!isFineTunedModel(status.activeModel) || isOlderFineTunedModel(status.activeModel));
    downloadGroup.hidden = !isDownloading && !needsDownload;
    downloadBtn.disabled = isDownloading || uninstallingId !== null;
  }

  function renderModels(state: ModelState): void {
    const status: ModelStatus | null = state?.ok ? state.data : null;
    updateDownloadVisibility(status);
    const key = status
      ? `${status.kind}:${status.availableModels.join('|')}>${status.activeModel}:${isDownloading ? 'dl' : ''}:${uninstallingId ?? ''}:${confirmUninstallId ?? ''}`
      : 'none';
    modelDesc.textContent =
      status?.kind === 'slm'
        ? 'Your bridge runs the fine-tuned model.'
        : 'Models installed on this computer. Others show up here once they’re installed.';
    if (key === renderedModels) return;
    renderedModels = key;

    if (!status) {
      modelList.replaceChildren(
        h('div', { class: 'row placeholder' }, 'Connect to the bridge to choose a model.'),
      );
      return;
    }
    const hasLatest = status.availableModels.includes(FINE_TUNED_MODEL_ID);
    modelList.replaceChildren(
      ...status.availableModels.map((id) => {
        const info = describeModel(id);
        // The latest release always replaces older ones, so those can't be picked.
        const replaced = hasLatest && isOlderFineTunedModel(id);
        const input = h('input', { type: 'radio', name: modelName, value: id });
        input.checked = id === status.activeModel;
        input.disabled = !status.canSwitch || replaced || uninstallingId !== null;
        input.addEventListener('change', () => {
          if (input.checked) void selectModel(id);
        });

        const canUninstall = status.kind === 'registry' && isUninstallableModel(id);
        let uninstallBtn: HTMLButtonElement | null = null;
        if (canUninstall) {
          const isBusy = uninstallingId === id;
          const isConfirming = confirmUninstallId === id;
          uninstallBtn = h(
            'button',
            {
              class: 'button model-uninstall',
              type: 'button',
              'data-confirm': isConfirming ? 'true' : null,
              'aria-label': isConfirming
                ? `Confirm uninstall ${info.label}`
                : `Uninstall ${info.label}`,
            },
            icon('trash'),
            isBusy ? 'Removing…' : isConfirming ? 'Confirm' : 'Uninstall',
          );
          uninstallBtn.disabled = isDownloading || uninstallingId !== null;
          uninstallBtn.addEventListener('click', () => void requestUninstall(id));
        }

        return h(
          'div',
          { class: 'row model-row' },
          h(
            'label',
            { class: 'model-pick' },
            input,
            h(
              'div',
              { class: 'row-text' },
              h('div', { class: 'row-title' }, info.label),
              h('div', { class: 'row-desc mono' }, id),
            ),
            replaced
              ? h('span', { class: 'tag' }, 'Older version')
              : h('span', { class: `tag tag-${info.tier}` }, info.tierLabel),
          ),
          uninstallBtn,
        );
      }),
    );
  }

  function clearUninstallConfirm(): void {
    confirmUninstallId = null;
    if (confirmTimer) {
      clearTimeout(confirmTimer);
      confirmTimer = null;
    }
  }

  async function requestUninstall(id: string): Promise<void> {
    if (uninstallingId || isDownloading) return;
    modelError.textContent = '';
    if (confirmUninstallId !== id) {
      clearUninstallConfirm();
      confirmUninstallId = id;
      confirmTimer = setTimeout(() => {
        clearUninstallConfirm();
        renderedModels = '';
        renderModels(monitor.state);
      }, 5000);
      renderedModels = '';
      renderModels(monitor.state);
      return;
    }

    clearUninstallConfirm();
    if (isFineTunedModel(id) && ensureStrictModelSwitch && !(await ensureStrictModelSwitch())) {
      renderedModels = '';
      renderModels(monitor.state);
      return;
    }

    uninstallingId = id;
    renderedModels = '';
    renderModels(monitor.state);
    try {
      const result = await monitor.run(() => window.nutriguard.model.uninstall(id));
      if (result?.ok) {
        await settings.reload();
      } else {
        modelError.textContent = result?.error ?? 'Couldn’t uninstall the model.';
      }
    } catch {
      modelError.textContent = 'Couldn’t uninstall the model.';
    } finally {
      uninstallingId = null;
      renderedModels = '';
      void monitor.refresh();
    }
  }

  async function downloadFineTuned(): Promise<void> {
    if (isDownloading || uninstallingId !== null) return;
    isDownloading = true;
    clearUninstallConfirm();
    downloadError.textContent = '';
    renderModels(monitor.state);
    applyDownloadProgress({
      phase: 'downloading',
      message: 'Downloading…',
      percent: 0,
    });
    try {
      const result = await window.nutriguard.model.downloadFineTuned();
      if (result.ok) {
        applyDownloadProgress({ phase: 'ready', message: 'Ready!', percent: 100 });
        await settings.reload();
        renderedModels = '';
        await monitor.refresh();
      } else {
        downloadError.textContent = result.error;
        downloadProgress.hidden = true;
      }
    } catch {
      downloadError.textContent = 'Couldn’t download the fine-tuned model.';
      downloadProgress.hidden = true;
    } finally {
      isDownloading = false;
      renderModels(monitor.state);
    }
  }

  async function selectModel(id: string): Promise<void> {
    modelError.textContent = '';
    if (!isFineTunedModel(id) && ensureStrictModelSwitch && !(await ensureStrictModelSwitch())) {
      renderedModels = '';
      void monitor.refresh();
      return;
    }
    const result = await monitor.run(() => window.nutriguard.model.select(id));
    if (result?.ok) {
      await settings.reload();
    } else {
      modelError.textContent = result?.error ?? 'Couldn’t switch models.';
      renderedModels = ''; // re-check the model that is really active
      void monitor.refresh();
    }
  }

  return { id: 'model', title: 'Local model', icon: 'chip', el };
}

function renderVerdict(verdict: TestVerdict): HTMLElement {
  const grade = verdict.grade ?? gradeFromHealth(verdict.healthScore);
  const band = gradeBand(grade);
  const outcome = actionOutcome(verdict.action);
  return h(
    'div',
    { class: `verdict band-${band}` },
    h(
      'div',
      { class: 'verdict-head' },
      h('span', { class: 'grade', 'aria-hidden': 'true' }, icon('sift')),
      h(
        'div',
        {},
        h('div', { class: 'verdict-title' }, verdict.title),
        h('div', { class: 'verdict-action' }, outcome),
      ),
    ),
    h('p', { class: 'verdict-reason' }, verdict.explanation),
    nutriScore(grade),
    h(
      'div',
      { class: 'verdict-meta' },
      `${describeModel(verdict.modelId.replace(/:fallback$/, '')).label} · `,
      `${verdict.inferenceMs.toFixed(1)} ms`,
      verdict.confidence === null ? '' : ` · ${Math.round(verdict.confidence)}% confident`,
      verdict.modelId.endsWith(':fallback') ? ' · model offline, used built-in rules' : '',
    ),
  );
}

/** The European Nutri-Score label: all five grades, this post's raised and enlarged. */
function nutriScore(grade: NutriGrade): HTMLElement {
  return h(
    'div',
    { class: 'nutri-score', role: 'img', 'aria-label': `Nutri-Score ${grade}` },
    h('span', { class: 'nutri-label' }, 'Nutri-Score'),
    h(
      'span',
      { class: 'nutri-scale', 'aria-hidden': 'true' },
      ...NUTRI_SCALE.map((letter) =>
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
}
