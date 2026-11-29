import type { NutriGuardApi } from '../core/api.ts';
import {
  type CodeKind,
  formatWait,
  type LockCodesResult,
  type LockResult,
  type LockStatus,
  normalizeBackupCode,
  normalizeSmsCode,
} from '../core/lock.ts';
import { h } from './dom.ts';
import { icon } from './icons.ts';

type AnyResult = LockResult | LockCodesResult;

export interface CodeFormOptions {
  api: NutriGuardApi;
  status: LockStatus;
  submitLabel: string;
  /** Unlock and strict mode accept backup codes; phone setup doesn't. */
  allowBackup: boolean;
  /** Shown under the form, e.g. "Couldn't reach Vonage" after the password step. */
  notice?: string;
  verify(kind: CodeKind, code: string): Promise<AnyResult>;
  /** Every answer from the main process, so the caller can follow the phase. */
  onResult(result: AnyResult): void;
  onVerified(result: AnyResult): void;
}

export interface CodeForm {
  el: HTMLElement;
  focus(): void;
  dispose(): void;
}

/**
 * The second step: a code texted with Vonage Verify, or a one-time backup code. Used on the
 * lock screen, for confirming the phone during setup, and in the strict-mode dialog.
 */
export function createCodeForm(opts: CodeFormOptions): CodeForm {
  let status = opts.status;
  let mode: CodeKind = opts.status.smsAvailable || !opts.allowBackup ? 'sms' : 'backup';
  let intervals: number[] = [];
  let timeouts: number[] = [];
  let busy = false;

  const el = h('div', { class: 'code-form' });
  const error = h('p', { class: 'field-error', role: 'alert' });
  const notice = h('p', { class: 'lock-notice', role: 'status' }, opts.notice ?? '');
  let input: HTMLInputElement | null = null;

  function clearTimers(): void {
    for (const timer of intervals) window.clearInterval(timer);
    for (const timer of timeouts) window.clearTimeout(timer);
    intervals = [];
    timeouts = [];
  }

  /** Disables `button` and counts down in its label, e.g. "Send a new code (42 s)". */
  function countdown(button: HTMLButtonElement, label: string, seconds: number): void {
    if (seconds <= 0) return;
    const until = Date.now() + seconds * 1000;
    const tick = () => {
      const left = (until - Date.now()) / 1000;
      if (left <= 0) {
        button.disabled = busy;
        button.textContent = label;
        window.clearInterval(timer);
        return;
      }
      button.disabled = true;
      button.textContent = `${label} (${formatWait(left)})`;
    };
    const timer = window.setInterval(tick, 500);
    intervals.push(timer);
    tick();
  }

  async function act(
    action: () => Promise<AnyResult>,
    buttons: HTMLButtonElement[],
  ): Promise<AnyResult | null> {
    if (busy) return null;
    busy = true;
    for (const button of buttons) button.disabled = true;
    error.textContent = '';
    try {
      const result = await action();
      status = result.status;
      opts.onResult(result);
      return result;
    } catch {
      error.textContent = 'Something went wrong. Try again.';
      return null;
    } finally {
      busy = false;
      for (const button of buttons) button.disabled = false;
    }
  }

  function render(): void {
    clearTimers();
    const smsMode = mode === 'sms';
    const submit = h('button', { class: 'button primary', type: 'submit' }, opts.submitLabel);
    const sendLabel = status.smsSent ? 'Send a new code' : 'Text me a code';
    const send = h('button', { class: 'button', type: 'button' }, sendLabel);
    const showInput = !smsMode || status.smsSent;

    input = showInput
      ? h('input', {
          class: `input code-input${smsMode ? '' : ' is-backup'}`,
          type: 'text',
          name: smsMode ? 'sms-code' : 'backup-code',
          'aria-label': smsMode ? 'Code from the text message' : 'Backup code',
          placeholder: smsMode ? '123456' : 'abcd-efgh',
          inputmode: smsMode ? 'numeric' : 'text',
          autocomplete: smsMode ? 'one-time-code' : 'off',
          spellcheck: 'false',
          maxlength: smsMode ? 10 : 12,
          required: true,
        })
      : null;

    const lead = smsMode
      ? status.smsSent
        ? `Enter the code we texted to ${status.phoneHint ?? 'your phone'}.`
        : `We’ll text a code to ${status.phoneHint ?? 'your phone'}.`
      : `Enter one of your backup codes. Each works once (${status.backupCodesLeft} left).`;

    const form = h(
      'form',
      { class: 'lock-form', novalidate: true },
      h('p', { class: 'lock-lead' }, lead),
      input,
      error,
      h(
        'div',
        { class: 'lock-actions' },
        showInput ? submit : null,
        smsMode && status.smsAvailable ? send : null,
      ),
    );

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!input) return;
      const raw = input.value;
      const clean = smsMode ? normalizeSmsCode(raw) : normalizeBackupCode(raw);
      if (!clean) {
        error.textContent = smsMode
          ? 'Enter the digits from the text message.'
          : 'A backup code has 8 letters and digits, like abcd-efgh.';
        input.focus();
        return;
      }
      void act(() => opts.verify(mode, clean), [submit, send]).then((result) => {
        if (!result) return;
        if (result.ok) {
          opts.onVerified(result);
          return;
        }
        error.textContent = result.error;
        if (input) {
          input.value = '';
          input.focus();
        }
        if (smsMode && !result.status.smsSent) render(); // expired: offer a new code
        lockFor(submit, result.status.codeRetryInSeconds);
      });
    });

    send.addEventListener('click', () => {
      void act(() => opts.api.lock.sendCode(), [submit, send]).then((result) => {
        if (!result) return;
        if (result.ok) {
          notice.textContent = '';
          render();
          input?.focus();
        } else {
          error.textContent = result.error;
          countdown(send, sendLabel, result.status.resendInSeconds);
        }
      });
    });

    const toggle =
      opts.allowBackup && (status.backupCodesLeft > 0 || !smsMode)
        ? h(
            'button',
            { class: 'link-button', type: 'button' },
            icon(smsMode ? 'key' : 'phone'),
            smsMode ? 'Use a backup code instead' : 'Use a texted code instead',
          )
        : null;
    toggle?.addEventListener('click', () => {
      mode = smsMode ? 'backup' : 'sms';
      render();
      input?.focus();
    });
    if (toggle && !status.smsAvailable && !smsMode) toggle.hidden = true;

    el.replaceChildren(form, notice, toggle ?? '');
    countdown(send, sendLabel, status.resendInSeconds);
    lockFor(submit, status.codeRetryInSeconds);
  }

  function lockFor(button: HTMLButtonElement, seconds: number): void {
    if (seconds <= 0) return;
    button.disabled = true;
    const timer = window.setTimeout(() => {
      button.disabled = false;
    }, seconds * 1000);
    timeouts.push(timer);
  }

  render();
  return {
    el,
    focus: () => (input ?? el.querySelector<HTMLButtonElement>('button'))?.focus(),
    dispose: clearTimers,
  };
}
