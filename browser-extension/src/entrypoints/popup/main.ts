import { browser } from 'wxt/browser';
import { type BlockMode, isBlockMode } from '../../core/block-mode';
import type { GuardRequest, GuardStatus } from '../../core/messages';
import { blockAdsSetting, blockModeSetting, readBlockAds, readBlockMode } from '../../settings';
import '../../styles/tokens.css';
import './style.css';

const PLATFORM_NAMES: Record<GuardStatus['platform'], string> = {
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
};

const MODE_HINTS: Record<BlockMode, string> = {
  blur: 'Blurred with a reason. You can still reveal them.',
  destroy: 'Removed from your feed. You won’t see them at all.',
};

const REFRESH_MS = 1000;

function getElement(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Popup is missing #${id}`);
  return el;
}

const statusEl = getElement('status');
const statsEl = getElement('stats');
const blockedLabelEl = getElement('blocked-label');
const blockedEl = getElement('blocked-count');
const seenEl = getElement('seen-count');
const seenLabelEl = getElement('seen-label');
const policyEl = getElement('policy');
const modeHintEl = getElement('mode-hint');
const modeInputs = [...document.querySelectorAll<HTMLInputElement>('input[name="block-mode"]')];
const adsToggle = getElement('block-ads') as HTMLInputElement;
const adsCountEl = getElement('ads-count');

// ---- Blur / destroy switch ------------------------------------------------

function renderMode(mode: BlockMode): void {
  for (const input of modeInputs) input.checked = input.value === mode;
  modeHintEl.textContent = MODE_HINTS[mode];
  blockedLabelEl.textContent = mode === 'destroy' ? 'Removed' : 'Blocked';
}

for (const input of modeInputs) {
  input.addEventListener('change', () => {
    if (!input.checked || !isBlockMode(input.value)) return;
    renderMode(input.value);
    void blockModeSetting.setValue(input.value);
  });
}

void readBlockMode()
  .then(renderMode)
  .catch(() => renderMode('blur'));
try {
  blockModeSetting.watch((mode) => {
    if (isBlockMode(mode)) renderMode(mode);
  });
} catch {
  // Storage unavailable (e.g. stale extension state before reload); keep status polling alive.
}

// ---- Block ads switch ------------------------------------------------------

adsToggle.addEventListener('change', () => {
  void blockAdsSetting.setValue(adsToggle.checked);
});

void readBlockAds()
  .then((on) => (adsToggle.checked = on))
  .catch(() => (adsToggle.checked = true));
try {
  blockAdsSetting.watch((on) => {
    if (typeof on === 'boolean') adsToggle.checked = on;
  });
} catch {
  // Storage unavailable; the switch still reflects the last read.
}

// ---- Status of the active tab ---------------------------------------------

const STATUS_TIMEOUT_MS = 1500;

async function requestStatus(): Promise<GuardStatus | null> {
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined) return null;
    const request: GuardRequest = { type: 'guard:status' };
    const result = await Promise.race<GuardStatus | null>([
      browser.tabs.sendMessage(tab.id, request).then((res) => (res as GuardStatus) ?? null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), STATUS_TIMEOUT_MS)),
    ]);
    return result && typeof result === 'object' && 'platform' in result ? result : null;
  } catch {
    // No content script in this tab: unsupported site, or the page predates the install.
    return null;
  }
}

function renderStatus(status: GuardStatus | null): void {
  if (!status) {
    statusEl.textContent = 'Open Instagram or LinkedIn (or reload the tab) to use NutriGuard.';
    statsEl.hidden = true;
    policyEl.textContent = '';
    return;
  }
  statusEl.textContent = `Active on ${PLATFORM_NAMES[status.platform]}`;
  statsEl.hidden = false;
  blockedEl.textContent = String(status.blockedCount);
  adsCountEl.hidden = !status.blockAds || status.adsBlocked === 0;
  adsCountEl.textContent = `${status.adsBlocked} ${status.adsBlocked === 1 ? 'ad' : 'ads'}`;
  seenEl.textContent = String(status.seenCount);
  seenLabelEl.textContent = status.kind === 'reel' ? 'Reels seen' : 'Posts seen';
  policyEl.textContent =
    status.engine === 'slm'
      ? `Local AI (${status.modelName ?? 'Qwen3.5-0.8B-LoRA'}): flagging harmful posts offline.`
      : `Demo: every ${ordinal(status.everyNth)} post and reel is flagged.`;
}

function ordinal(n: number): string {
  const suffix =
    n % 10 === 1 && n !== 11
      ? 'st'
      : n % 10 === 2 && n !== 12
        ? 'nd'
        : n % 10 === 3 && n !== 13
          ? 'rd'
          : 'th';
  return `${n}${suffix}`;
}

async function refresh(): Promise<void> {
  renderStatus(await requestStatus());
}

void refresh();
setInterval(() => void refresh(), REFRESH_MS);
