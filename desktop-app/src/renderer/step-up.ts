import type { NutriGuardApi } from '../core/api.ts';
import type { LockStatus } from '../core/lock.ts';
import { type CodeForm, createCodeForm } from './code-form.ts';
import { h } from './dom.ts';
import { icon } from './icons.ts';

export interface StepUpDialog {
  el: HTMLDialogElement;
  /** Asks for a fresh code; true once one was entered (valid for a few minutes). */
  request(reason: string): Promise<boolean>;
}

/**
 * Strict mode: loosening filters, turning strict mode off, new backup codes and removing
 * the lock all need a fresh code, even while the app is unlocked.
 */
export function createStepUpDialog(
  api: NutriGuardApi,
  onStatus: (status: LockStatus) => void,
): StepUpDialog {
  const body = h('div', { class: 'dialog-body' });
  const cancel = h('button', { class: 'button', type: 'button' }, 'Cancel');
  const el = h(
    'dialog',
    { class: 'step-up', 'aria-labelledby': 'step-up-title' },
    h(
      'div',
      { class: 'lock-head' },
      h('div', { class: 'logo lock-logo', 'aria-hidden': 'true' }, icon('lock', 'icon logo-icon')),
      h('h2', { class: 'lock-title', id: 'step-up-title' }, 'Enter a fresh code'),
    ),
    body,
    h('div', { class: 'dialog-footer' }, cancel),
  );

  let form: CodeForm | null = null;
  let settle: ((ok: boolean) => void) | null = null;

  function finish(ok: boolean): void {
    form?.dispose();
    form = null;
    if (!ok) void api.lock.cancelStepUp().then((result) => onStatus(result.status));
    if (el.open) el.close();
    settle?.(ok);
    settle = null;
  }

  cancel.addEventListener('click', () => finish(false));
  el.addEventListener('cancel', (event) => {
    event.preventDefault();
    finish(false);
  });

  return {
    el,
    async request(reason) {
      if (settle) return false;
      const started = await api.lock.beginStepUp();
      onStatus(started.status);
      return new Promise<boolean>((resolve) => {
        settle = resolve;
        const intro = h('p', { class: 'lock-text' }, reason);
        if (!started.ok) {
          body.replaceChildren(
            intro,
            h('p', { class: 'field-error', role: 'alert' }, started.error),
          );
        } else {
          form = createCodeForm({
            api,
            status: started.status,
            submitLabel: 'Confirm',
            allowBackup: true,
            verify: (kind, code) => api.lock.verifyCode(kind, code),
            onResult: (result) => onStatus(result.status),
            onVerified: () => finish(true),
          });
          body.replaceChildren(intro, form.el);
        }
        el.showModal();
        form?.focus();
      });
    },
  };
}
