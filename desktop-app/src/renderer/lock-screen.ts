import type { NutriGuardApi } from '../core/api.ts';
import {
  checkPassword,
  formatBackupCode,
  type LockCodesResult,
  type LockResult,
  type LockStatus,
  normalizePhone,
  PASSWORD_MIN,
} from '../core/lock.ts';
import { type CodeForm, createCodeForm } from './code-form.ts';
import { h, uid } from './dom.ts';
import { icon } from './icons.ts';

export interface LockScreen {
  el: HTMLElement;
  /** The lock changed in the main process (e.g. a code expired). */
  update(status: LockStatus): void;
}

/**
 * Everything shown before the filters: first-launch setup, the password, the second step
 * and, once, the new backup codes. Calls `onOpen` when the app may be shown.
 */
export function createLockScreen(
  api: NutriGuardApi,
  initial: LockStatus,
  onOpen: (status: LockStatus) => void,
): LockScreen {
  let status = initial;
  let shownKey = '';
  let backupCodes: string[] | null = null;
  let notice = '';
  let codeForm: CodeForm | null = null;

  const card = h('div', { class: 'lock-card', 'data-glass': true });
  const el = h(
    'div',
    { class: 'lock-screen' },
    h('div', { class: 'lock-drag', 'aria-hidden': 'true' }),
    card,
  );

  const viewKey = (s: LockStatus) =>
    `${s.phase}:${s.setupStep ?? ''}:${backupCodes ? 'codes' : ''}`;

  function apply(result: LockResult | LockCodesResult): void {
    status = result.status;
    if (result.ok && 'notice' in result) notice = result.notice ?? '';
  }

  function render(): void {
    shownKey = viewKey(status);
    codeForm?.dispose();
    codeForm = null;
    if (backupCodes) {
      card.replaceChildren(...backupCodesStep(backupCodes));
    } else if (status.phase === 'setup') {
      card.replaceChildren(
        ...(status.setupStep === 'verify-phone' ? setupCodeStep() : setupStep()),
      );
    } else if (status.phase === 'locked') {
      card.replaceChildren(...passwordStep());
    } else if (status.phase === 'verify') {
      card.replaceChildren(...secondStep());
    } else {
      onOpen(status);
      return;
    }
    const first = card.querySelector<HTMLElement>('input, .lock-actions .button');
    first?.focus();
  }

  /** Runs a main-process action with the form disabled; re-renders if the step changed. */
  async function act(
    form: HTMLFormElement,
    error: HTMLElement,
    action: () => Promise<LockResult | LockCodesResult>,
  ): Promise<LockResult | LockCodesResult | null> {
    const buttons = [...form.querySelectorAll('button')];
    for (const button of buttons) button.disabled = true;
    error.textContent = '';
    try {
      const result = await action();
      apply(result);
      if (!result.ok) error.textContent = result.error;
      return result;
    } catch {
      error.textContent = 'Something went wrong. Try again.';
      return null;
    } finally {
      for (const button of buttons) button.disabled = false;
    }
  }

  // ---- Setup: password and phone ----------------------------------------------------

  function setupStep(): HTMLElement[] {
    const password = field('Password', {
      type: 'password',
      autocomplete: 'new-password',
      minlength: PASSWORD_MIN,
    });
    const confirm = field('Repeat password', { type: 'password', autocomplete: 'new-password' });
    const phone = field('Mobile number', {
      type: 'tel',
      autocomplete: 'tel',
      placeholder: '+49 170 1234567',
    });
    const error = h('p', { class: 'field-error', role: 'alert' });
    const submit = h('button', { class: 'button primary', type: 'submit' }, 'Text me a code');
    const later = h('button', { class: 'button', type: 'button' }, 'Set up later');

    const form = h(
      'form',
      { class: 'lock-form', novalidate: true },
      password.el,
      confirm.el,
      phone.el,
      h(
        'p',
        { class: 'field-hint' },
        `At least ${PASSWORD_MIN} characters. Your number with country code; codes are texted with Vonage Verify.`,
      ),
      status.smsAvailable
        ? null
        : h(
            'p',
            { class: 'lock-warning', role: 'note' },
            icon('alert'),
            h(
              'span',
              {},
              'Texting codes isn’t set up on this computer. Add ',
              h('code', { class: 'code' }, 'VONAGE_API_KEY'),
              ' and ',
              h('code', { class: 'code' }, 'VONAGE_API_SECRET'),
              ' to .env.local, then restart NutriGuard.',
            ),
          ),
      error,
      h('div', { class: 'lock-actions' }, submit, status.configured ? null : later),
    );
    submit.disabled = !status.smsAvailable;

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const problem = checkPassword(password.input.value);
      if (problem) return showError(error, password.input, problem);
      if (password.input.value !== confirm.input.value) {
        return showError(error, confirm.input, 'The passwords don’t match.');
      }
      if (!normalizePhone(phone.input.value)) {
        return showError(
          error,
          phone.input,
          'Enter your number with country code, like +49 170 1234567.',
        );
      }
      void act(form, error, () =>
        api.lock.submitSetup(password.input.value, phone.input.value),
      ).then((result) => {
        if (result?.ok) render();
        submit.disabled = !status.smsAvailable;
      });
    });
    later.addEventListener('click', () => {
      void act(form, error, () => api.lock.dismissSetup()).then((result) => {
        if (result?.ok) render();
      });
    });

    return [
      head(
        'Lock NutriGuard',
        'Choose a password and add your phone. Each time NutriGuard opens, you’ll enter the password and a code we text you. All of it stays on this computer.',
      ),
      form,
    ];
  }

  // ---- Setup: confirm the phone -----------------------------------------------------

  function setupCodeStep(): HTMLElement[] {
    const back = h('button', { class: 'link-button', type: 'button' }, 'Change number or password');
    back.addEventListener('click', () => {
      void api.lock.cancelSetupStep().then((result) => {
        apply(result);
        render();
      });
    });
    codeForm = createCodeForm({
      api,
      status,
      submitLabel: 'Confirm',
      allowBackup: false,
      verify: (_kind, code) => api.lock.finishSetup(code),
      onResult: apply,
      onVerified: (result) => {
        if ('backupCodes' in result && result.ok) backupCodes = result.backupCodes;
        render();
      },
    });
    return [
      head('Check your phone', 'This confirms the number before the lock is turned on.'),
      codeForm.el,
      back,
    ];
  }

  // ---- Setup: backup codes, shown once ----------------------------------------------

  function backupCodesStep(codes: string[]): HTMLElement[] {
    const done = h('button', { class: 'button primary', type: 'button' }, 'I saved my codes');
    done.addEventListener('click', () => {
      backupCodes = null;
      render();
    });
    return [
      head(
        'Save your backup codes',
        'Each code unlocks NutriGuard once, also without internet. Write them down or keep them somewhere safe: they won’t be shown again.',
      ),
      backupCodeList(codes),
      h('div', { class: 'lock-actions' }, done),
    ];
  }

  // ---- Locked: password -------------------------------------------------------------

  function passwordStep(): HTMLElement[] {
    const password = field('Password', { type: 'password', autocomplete: 'current-password' });
    const error = h('p', { class: 'field-error', role: 'alert' });
    const submit = h('button', { class: 'button primary', type: 'submit' }, 'Continue');
    const form = h(
      'form',
      { class: 'lock-form', novalidate: true },
      password.el,
      error,
      h('div', { class: 'lock-actions' }, submit),
    );
    const holdOff = (seconds: number) => {
      if (seconds <= 0) return;
      submit.disabled = true;
      window.setTimeout(() => (submit.disabled = false), seconds * 1000);
    };
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!password.input.value) return showError(error, password.input, 'Enter your password.');
      void act(form, error, () => api.lock.unlock(password.input.value)).then((result) => {
        if (result?.ok) return render();
        password.input.value = '';
        password.input.focus();
        holdOff(status.passwordRetryInSeconds);
      });
    });
    if (status.passwordRetryInSeconds > 0) {
      error.textContent = 'Too many wrong tries. Wait a moment before the next one.';
      holdOff(status.passwordRetryInSeconds);
    }
    return [head('NutriGuard is locked', 'Enter your password to open your filters.'), form];
  }

  // ---- Locked: second step ----------------------------------------------------------

  function secondStep(): HTMLElement[] {
    const restart = h('button', { class: 'link-button', type: 'button' }, 'Start over');
    restart.addEventListener('click', () => {
      void api.lock.lockNow().then((result) => {
        apply(result);
        render();
      });
    });
    codeForm = createCodeForm({
      api,
      status,
      submitLabel: 'Unlock',
      allowBackup: true,
      notice,
      verify: (kind, code) => api.lock.verifyCode(kind, code),
      onResult: apply,
      onVerified: () => render(),
    });
    notice = '';
    return [
      head('Second step', 'A code proves it’s you, even if someone knows your password.'),
      codeForm.el,
      restart,
    ];
  }

  render();
  return {
    el,
    update(next) {
      status = next;
      if (viewKey(next) !== shownKey) render();
    },
  };
}

function head(title: string, text: string): HTMLElement {
  return h(
    'div',
    { class: 'lock-head' },
    h('div', { class: 'logo lock-logo', 'aria-hidden': 'true' }, icon('lock', 'icon logo-icon')),
    h('h1', { class: 'lock-title' }, title),
    h('p', { class: 'lock-text' }, text),
  );
}

function field(
  label: string,
  attrs: Record<string, string | number | boolean>,
): { el: HTMLElement; input: HTMLInputElement } {
  const id = uid('field');
  const input = h('input', { class: 'input', id, spellcheck: 'false', ...attrs });
  return { el: h('div', { class: 'field' }, h('label', { for: id }, label), input), input };
}

function showError(error: HTMLElement, input: HTMLInputElement, message: string): void {
  error.textContent = message;
  input.focus();
}

/** The codes in two columns, selectable so they can be copied. */
export function backupCodeList(codes: string[]): HTMLElement {
  return h(
    'ol',
    { class: 'backup-codes', 'aria-label': 'Backup codes' },
    codes.map((code) => h('li', { class: 'backup-code mono' }, formatBackupCode(code))),
  );
}
