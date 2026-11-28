import { browser } from 'wxt/browser';
import type { GuardRequest, GuardStatus } from '../../core/messages';
import '../../styles/tokens.css';
import './style.css';

const PLATFORM_NAMES: Record<GuardStatus['platform'], string> = {
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
};

const REFRESH_MS = 1000;

function getElement(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Popup is missing #${id}`);
  return el;
}

const statusEl = getElement('status');
const statsEl = getElement('stats');
const blockedEl = getElement('blocked-count');
const seenEl = getElement('seen-count');
const seenLabelEl = getElement('seen-label');
const modeEl = getElement('mode');

async function requestStatus(): Promise<GuardStatus | null> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return null;
  try {
    const request: GuardRequest = { type: 'guard:status' };
    return (await browser.tabs.sendMessage(tab.id, request)) as GuardStatus;
  } catch {
    // No content script in this tab: unsupported site, or the page predates the install.
    return null;
  }
}

function render(status: GuardStatus | null): void {
  if (!status) {
    statusEl.textContent = 'Open Instagram or LinkedIn (or reload the tab) to use NutriGuard.';
    statsEl.hidden = true;
    modeEl.textContent = '';
    return;
  }
  statusEl.textContent = `Active on ${PLATFORM_NAMES[status.platform]}`;
  statsEl.hidden = false;
  blockedEl.textContent = String(status.blockedCount);
  seenEl.textContent = String(status.seenCount);
  seenLabelEl.textContent = status.kind === 'reel' ? 'Reels seen' : 'Posts seen';
  modeEl.textContent =
    status.mode === 'slm'
      ? `Local AI (${status.modelName ?? 'Qwen3.5-0.8B-LoRA'}): harmful posts are blocked offline.`
      : `Demo mode: every ${ordinal(status.everyNth)} post and reel is blocked.`;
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
  render(await requestStatus());
}

void refresh();
setInterval(() => void refresh(), REFRESH_MS);
