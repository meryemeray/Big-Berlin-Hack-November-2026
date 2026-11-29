import { browser } from 'wxt/browser';
import { type BlockMode, isBlockMode } from '../../core/block-mode';
import type {
  GuardRequest,
  GuardStatus,
  SlmHealthRequest,
  SlmHealthResponse,
} from '../../core/messages';
import { popupLocks, type Restriction, restriction } from '../../core/strict-mode';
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
const strictNoteEl = getElement('strict-note');

// ---- Desktop app locked / strict mode ----------------------------------------

const RESTRICTION_NOTES: Record<Exclude<Restriction, null>, string> = {
  locked: 'NutriGuard is locked. Unlock the app to loosen these.',
  strict: 'Strict mode is on. To loosen these, use the NutriGuard app.',
};

/** Reported by the local bridge: the desktop app is locked or in strict mode. */
let restricted: Restriction = null;
/**
 * Hold restriction-sensitive toggles disabled until the first bridge health probe finishes.
 * Why: prevents a brief unlocked click window when opening the popup while strict/2FA lock is active.
 */
let lockStateResolved = false;

function currentMode(): BlockMode {
  const checked = modeInputs.find((input) => input.checked)?.value;
  return isBlockMode(checked) ? checked : 'blur';
}

function renderLocks(): void {
  const locks = popupLocks(restricted !== null, currentMode(), adsToggle.checked);
  for (const input of modeInputs) {
    input.disabled = !lockStateResolved || (input.value === 'blur' && locks.blur);
  }
  adsToggle.disabled = !lockStateResolved || locks.blockAds;
  strictNoteEl.hidden = restricted === null;
  strictNoteEl.textContent = restricted ? RESTRICTION_NOTES[restricted] : '';
}

async function refreshStrictMode(): Promise<void> {
  try {
    const request: SlmHealthRequest = { type: 'slm:health' };
    const health = (await browser.runtime.sendMessage(request)) as SlmHealthResponse | undefined;
    restricted = restriction(health);
  } catch {
    restricted = null; // bridge or background unavailable: nothing to enforce here
  }
  lockStateResolved = true;
  renderLocks();
}

// ---- Blur / destroy switch ------------------------------------------------

function renderMode(mode: BlockMode): void {
  for (const input of modeInputs) input.checked = input.value === mode;
  modeHintEl.textContent = MODE_HINTS[mode];
  blockedLabelEl.textContent = mode === 'destroy' ? 'Removed' : 'Blocked';
  renderLocks();
}

let shownMode: BlockMode = 'blur';
for (const input of modeInputs) {
  input.addEventListener('change', () => {
    if (!input.checked || !isBlockMode(input.value)) return;
    if (
      input.value === 'blur' &&
      popupLocks(restricted !== null, shownMode, adsToggle.checked).blur
    ) {
      renderMode(shownMode); // strict mode: no going back to Blur from here
      return;
    }
    shownMode = input.value;
    renderMode(input.value);
    void blockModeSetting.setValue(input.value);
  });
}

const showMode = (mode: BlockMode) => {
  shownMode = mode;
  renderMode(mode);
};
void readBlockMode()
  .then(showMode)
  .catch(() => showMode('blur'));
try {
  blockModeSetting.watch((mode) => {
    if (isBlockMode(mode)) showMode(mode);
  });
} catch {
  // Storage unavailable (e.g. stale extension state before reload); keep status polling alive.
}

// ---- Block ads switch ------------------------------------------------------

adsToggle.addEventListener('change', () => {
  if (!adsToggle.checked && restricted) {
    adsToggle.checked = true; // locked or strict: switching ad blocking off needs the app
    return;
  }
  void blockAdsSetting.setValue(adsToggle.checked);
  renderLocks();
});

const showAds = (on: boolean) => {
  adsToggle.checked = on;
  renderLocks();
};
void readBlockAds()
  .then(showAds)
  .catch(() => showAds(true));
try {
  blockAdsSetting.watch((on) => {
    if (typeof on === 'boolean') showAds(on);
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
      ? `Local AI (${status.modelName ?? 'LFM2.5-350M-LoRA'}): flagging harmful posts offline.`
      : `Demo: every ${ordinal(status.everyNth)} post and reel is flagged.`;
}

function ordinal(n: number): string {
  const mod100 = n % 100;
  const suffix =
    n % 10 === 1 && mod100 !== 11
      ? 'st'
      : n % 10 === 2 && mod100 !== 12
        ? 'nd'
        : n % 10 === 3 && mod100 !== 13
          ? 'rd'
          : 'th';
  return `${n}${suffix}`;
}

async function refresh(): Promise<void> {
  void refreshStrictMode();
  renderStatus(await requestStatus());
}

void refresh();
setInterval(() => void refresh(), REFRESH_MS);
