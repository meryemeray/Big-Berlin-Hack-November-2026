import { browser } from 'wxt/browser';
import { type BlockMode, isBlockMode } from '../../core/block-mode';
import type {
  GuardRequest,
  GuardStatus,
  SlmHealthRequest,
  SlmHealthResponse,
} from '../../core/messages';
import {
  briefForPlatform,
  briefForUrl,
  type PlatformBrief,
} from '../../core/platform-brief';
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

// ---- Expandable Top Platform Nutrition Facts -------------------------------

const briefDrawerEl = getElement('platform-brief') as HTMLDetailsElement;
const briefTitleEl = getElement('brief-title');
const briefGapEl = getElement('brief-gap');
const briefScaleEl = getElement('brief-scale');
const briefRiskEl = getElement('brief-risk');
const briefMetersEl = getElement('brief-meters');
const briefFactsEl = getElement('brief-facts');
const briefWatchoutsEl = getElement('brief-watchouts');
const briefScamEl = getElement('brief-scam');
const briefPatternsEl = getElement('brief-patterns');

const RISK_SHORT_LABELS: Record<PlatformBrief['scamRisk'], string> = {
  low: 'Low scam risk',
  moderate: 'Moderate scam risk',
  high: 'High scam risk',
  critical: 'Critical scam risk',
};

let renderedBriefDomain: string | null = null;
let userToggledBrief = false;

briefDrawerEl.addEventListener('toggle', () => {
  userToggledBrief = true;
});

function buildMeterRow(label: string, score: number, badgeText: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'nf-meter-row';

  const head = document.createElement('div');
  head.className = 'nf-meter-head';
  const name = document.createElement('span');
  name.className = 'nf-meter-label';
  name.textContent = label;
  const val = document.createElement('span');
  val.className = 'nf-meter-val';
  const level = score >= 75 ? 'high' : score >= 45 ? 'mid' : 'low';
  val.dataset.level = level;
  val.textContent = `${badgeText} · ${score}%`;
  head.append(name, val);

  const track = document.createElement('div');
  track.className = 'nf-track';
  const fill = document.createElement('div');
  fill.className = 'nf-fill';
  fill.dataset.level = level;
  fill.style.width = `${Math.max(4, score)}%`;
  track.appendChild(fill);

  row.append(head, track);
  return row;
}

function buildFactRow(term: string, detail: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'nf-fact-row';
  const dt = document.createElement('dt');
  dt.textContent = term;
  const dd = document.createElement('dd');
  dd.textContent = detail;
  wrap.append(dt, dd);
  return wrap;
}

function renderBrief(brief: PlatformBrief | null, isFeedActive: boolean): void {
  if (!brief) {
    briefDrawerEl.hidden = true;
    renderedBriefDomain = null;
    return;
  }

  briefDrawerEl.hidden = false;
  if (renderedBriefDomain !== brief.domain) {
    renderedBriefDomain = brief.domain;
    briefTitleEl.textContent = brief.displayName;
    briefGapEl.textContent = `Claims ${brief.policyGrade} → Reality ${brief.observedGrade}`;

    briefScaleEl.replaceChildren(
      ...(['A', 'B', 'C', 'D', 'E'] as const).map((g) => {
        const cell = document.createElement('span');
        cell.className = 'nf-grade-cell';
        cell.dataset.grade = g;
        if (g === brief.effectiveGrade) cell.dataset.active = 'true';
        cell.textContent = g;
        return cell;
      }),
    );

    briefRiskEl.textContent = RISK_SHORT_LABELS[brief.scamRisk];
    briefRiskEl.dataset.risk = brief.scamRisk;

    briefMetersEl.replaceChildren(
      buildMeterRow('Scam reputation', brief.scamScore, brief.scamRisk.toUpperCase()),
      buildMeterRow(
        'UI dark patterns',
        brief.darkPatternScore,
        brief.darkPatternScore >= 75
          ? 'PERVASIVE'
          : brief.darkPatternScore >= 40
            ? 'ELEVATED'
            : 'MINIMAL',
      ),
      buildMeterRow(
        'Algorithmic hook',
        brief.algoHookScore,
        brief.algoHookScore >= 80 ? 'MAXIMIZED' : 'LOW',
      ),
    );

    briefFactsEl.replaceChildren(
      buildFactRow('Ad vetting', brief.adVetting),
      buildFactRow('Delete account', brief.deleteSteps),
      buildFactRow('AI opt-out', brief.aiOptOut),
    );

    briefWatchoutsEl.replaceChildren(
      ...brief.watchOuts.map((tag) => {
        const chip = document.createElement('span');
        chip.className = 'nf-chip';
        chip.textContent = tag;
        return chip;
      }),
    );

    briefScamEl.textContent = brief.reviewSummary;
    briefPatternsEl.replaceChildren(
      ...brief.darkPatterns.map((pattern) => {
        const li = document.createElement('li');
        li.textContent = pattern;
        return li;
      }),
    );

    // On tracked non-feed sites (e.g. Temu, TikTok), expand automatically so the card is front and center.
    if (!userToggledBrief && !isFeedActive) {
      briefDrawerEl.open = true;
    }
  }
}

// ---- Desktop app locked / strict mode ----------------------------------------

const RESTRICTION_NOTES: Record<Exclude<Restriction, null>, string> = {
  locked: 'Sift is locked. Unlock the app to loosen these.',
  strict: 'Strict mode is on. To loosen these, use the Sift app.',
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

async function requestStatus(): Promise<{ status: GuardStatus | null; tabUrl?: string }> {
  let tabUrl: string | undefined;
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    tabUrl = tab?.url;
    if (tab?.id === undefined) return { status: null, tabUrl };
    const request: GuardRequest = { type: 'guard:status' };
    const result = await Promise.race<GuardStatus | null>([
      browser.tabs.sendMessage(tab.id, request).then((res) => (res as GuardStatus) ?? null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), STATUS_TIMEOUT_MS)),
    ]);
    const status = result && typeof result === 'object' && 'platform' in result ? result : null;
    return { status, tabUrl };
  } catch {
    // No content script in this tab: unsupported site, or the page predates the install.
    // Preserve tabUrl so non-feed platform dossiers (TikTok, Temu, Wikipedia) still render.
    return { status: null, tabUrl };
  }
}

function renderStatus(status: GuardStatus | null): void {
  if (!status) {
    statusEl.textContent = 'Open Instagram or LinkedIn (or reload the tab) to use Sift.';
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
  const { status, tabUrl } = await requestStatus();
  renderStatus(status);
  const brief = status ? briefForPlatform(status.platform) : briefForUrl(tabUrl);
  renderBrief(brief, status !== null);
}

void refresh();
setInterval(() => void refresh(), REFRESH_MS);
