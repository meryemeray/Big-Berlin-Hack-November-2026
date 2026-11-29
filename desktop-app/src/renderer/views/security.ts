import type { NutriGuardApi } from '../../core/api.ts';
import { BACKUP_CODE_COUNT, type LockResult, type LockStatus } from '../../core/lock.ts';
import { helpLink, sectionHead, segmented } from '../components.ts';
import { h } from '../dom.ts';
import { icon } from '../icons.ts';
import { backupCodeList } from '../lock-screen.ts';
import type { LockState } from '../state.ts';
import type { StepUpDialog } from '../step-up.ts';
import { HELP_ANCHORS } from './help.ts';
import type { Navigate, View } from './view.ts';

/** The App lock page: lock now, strict mode, backup codes, turn the lock off. */
export function createSecurityView(
  api: NutriGuardApi,
  lock: LockState,
  stepUp: StepUpDialog,
  navigate: Navigate,
): View {
  const error = h('p', { class: 'field-error', role: 'alert' });
  const run = async (action: () => Promise<LockResult>): Promise<boolean> => {
    error.textContent = '';
    const result = await action();
    lock.set(result.status);
    if (!result.ok) error.textContent = result.error;
    return result.ok;
  };

  // ---- Not set up -------------------------------------------------------------
  const setUp = h(
    'button',
    { class: 'button primary', type: 'button' },
    icon('lock'),
    'Set up app lock',
  );
  setUp.addEventListener('click', () => void run(() => api.lock.beginSetup()));
  const offSection = h(
    'section',
    { class: 'section' },
    sectionHead('App lock'),
    h(
      'div',
      { class: 'group', 'data-glass': true },
      row(
        'Off',
        'Ask for a password and a texted code each time NutriGuard opens, so nobody else can change your filters.',
        setUp,
      ),
    ),
  );

  // ---- Set up -------------------------------------------------------------------
  const lockNow = h('button', { class: 'button', type: 'button' }, icon('lock'), 'Lock now');
  lockNow.addEventListener('click', () => void run(() => api.lock.lockNow()));
  const onDesc = h('div', { class: 'row-desc' });
  const smsDesc = h('div', { class: 'row-desc' });

  const strict = segmented({
    label: 'Strict mode',
    options: [
      { value: 'on', label: 'On' },
      { value: 'off', label: 'Off' },
    ],
    onChange: (value) => void setStrict(value === 'on'),
  });

  async function setStrict(on: boolean): Promise<void> {
    if (!on && lock.current.strictMode) {
      // Refresh live step-up status from main process so an expired 3-min window prompts cleanly.
      const fresh = await api.lock.status();
      lock.set(fresh);
      if (fresh.stepUpSecondsLeft <= 0) {
        const confirmed = await stepUp.request('Turning strict mode off needs a fresh code.');
        if (!confirmed) {
          strict.set('on');
          return;
        }
      }
    }
    if (!(await run(() => api.lock.setStrictMode(on))))
      strict.set(lock.current.strictMode ? 'on' : 'off');
  }

  const codesTitle = h('div', { class: 'row-title' });
  const newCodes = h('button', { class: 'button', type: 'button' }, 'Make new codes');
  const codesPanel = h('div', { class: 'codes-panel', hidden: true });
  newCodes.addEventListener('click', () => {
    void (async () => {
      if (!(await stepUp.request('New backup codes need a fresh code. The old ones stop working.')))
        return;
      const result = await api.lock.newBackupCodes();
      lock.set(result.status);
      if (!result.ok) {
        error.textContent = result.error;
        return;
      }
      codesPanel.replaceChildren(
        h('p', { class: 'row-desc' }, 'Your new codes. Save them now: they won’t be shown again.'),
        backupCodeList(result.backupCodes),
      );
      codesPanel.hidden = false;
    })();
  });

  const remove = h('button', { class: 'button', type: 'button' }, 'Turn off');
  remove.addEventListener('click', () => {
    void (async () => {
      if (!(await stepUp.request('Turning the app lock off needs a fresh code.'))) return;
      codesPanel.hidden = true;
      await run(() => api.lock.remove());
    })();
  });

  const onSections = [
    h(
      'section',
      { class: 'section' },
      sectionHead(
        'App lock',
        undefined,
        helpLink('How does it work?', navigate, HELP_ANCHORS.lock),
      ),
      h(
        'div',
        { class: 'group', 'data-glass': true },
        row('On', onDesc, lockNow),
        h(
          'div',
          { class: 'row' },
          h(
            'div',
            { class: 'row-text' },
            h('div', { class: 'row-title' }, 'Texted codes'),
            smsDesc,
          ),
        ),
      ),
    ),
    h(
      'section',
      { class: 'section' },
      sectionHead('Strict mode'),
      h(
        'div',
        { class: 'group', 'data-glass': true },
        row(
          'Strict mode',
          'Loosening a filter, turning strict mode off or removing the lock needs a fresh code, even while NutriGuard is open. The browser extension’s switches lock too.',
          strict.el,
        ),
      ),
    ),
    h(
      'section',
      { class: 'section' },
      sectionHead('Backup codes', 'For when there’s no signal. Each code works once.'),
      h(
        'div',
        { class: 'group', 'data-glass': true },
        h(
          'div',
          { class: 'row' },
          h(
            'div',
            { class: 'row-text' },
            codesTitle,
            h('div', { class: 'row-desc' }, 'Making new codes needs a fresh code.'),
          ),
          newCodes,
        ),
        codesPanel,
      ),
    ),
    h(
      'section',
      { class: 'section' },
      sectionHead('Turn off'),
      h(
        'div',
        { class: 'group', 'data-glass': true },
        row('Turn off the app lock', 'Also turns strict mode off. Needs a fresh code.', remove),
      ),
    ),
  ];

  const el = h(
    'section',
    { class: 'page', 'aria-labelledby': 'page-title' },
    h(
      'p',
      { class: 'page-intro' },
      'Keep your filters to yourself. The lock lives on this computer: there’s no account and nothing in the cloud.',
    ),
    error,
    offSection,
    onSections,
  );
  error.classList.add('page-error');

  lock.subscribe((status: LockStatus) => {
    offSection.hidden = status.configured;
    for (const section of onSections) section.hidden = !status.configured;
    onDesc.textContent = `Asks for your password and a code texted to ${status.phoneHint ?? 'your phone'}. Locks after ${Math.round(status.idleLockSeconds / 60) || 1} min without use, when the computer sleeps and when you close the window.`;
    smsDesc.textContent = status.smsAvailable
      ? 'Sent with Vonage Verify. Without internet, use a backup code.'
      : 'Not set up on this computer (no Vonage keys in .env.local). Use your backup codes.';
    strict.set(status.strictMode ? 'on' : 'off');
    codesTitle.textContent = `${status.backupCodesLeft} of ${BACKUP_CODE_COUNT} left`;
  });

  return {
    id: 'security',
    title: 'App lock',
    icon: 'lock',
    el,
    // Clear freshly displayed plaintext backup codes from the DOM as soon as the user leaves this page.
    onHide: () => {
      codesPanel.hidden = true;
      codesPanel.replaceChildren();
    },
  };
}

function row(title: string, desc: string | HTMLElement, control: HTMLElement): HTMLElement {
  return h(
    'div',
    { class: 'row' },
    h(
      'div',
      { class: 'row-text' },
      h('div', { class: 'row-title' }, title),
      typeof desc === 'string' ? h('div', { class: 'row-desc' }, desc) : desc,
    ),
    control,
  );
}
