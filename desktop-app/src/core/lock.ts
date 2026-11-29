/**
 * The local 2FA privacy lock, as the renderer sees it.
 *
 * Why a 2FA lock protects local filter settings:
 *   A user's Digital Diet (eating-disorder recovery presets, mental-health toggles, custom trigger
 *   topics) can reveal deeply sensitive personal and health information. Protecting it with a
 *   password + Vonage Verify v2 SMS OTP (plus single-use offline backup codes) keeps filters
 *   private on shared devices with zero cloud account and zero filter data leaving the machine.
 *   Secrets live strictly in the Electron main process; the renderer only receives `LockStatus`.
 */

/**
 * - `setup`: no lock yet (or the user asked to set one up); filters stay hidden.
 * - `locked`: waiting for the password.
 * - `verify`: password was right, waiting for the SMS code or a backup code.
 * - `unlocked`: the app is open (also when no lock is set up and setup was skipped).
 */
export type LockPhase = 'setup' | 'locked' | 'verify' | 'unlocked';

/**
 * Whether filtering keeps going while the app is locked: the local model answered the
 * app's last background check (`on`), didn't (`offline`), or hasn't been checked yet.
 * Shown on the lock screen; says nothing about your filters.
 */
export type ProtectionState = 'checking' | 'on' | 'offline';
export type SetupStep = 'details' | 'verify-phone';
export type CodeKind = 'sms' | 'backup';

export interface LockStatus {
  phase: LockPhase;
  /** A password and phone number are set up. */
  configured: boolean;
  /** Only in the `setup` phase. */
  setupStep: SetupStep | null;
  /** e.g. "+49 ••• ••67"; null before setup. */
  phoneHint: string | null;
  /** Vonage keys are configured on this computer. */
  smsAvailable: boolean;
  /** A code was texted for the current step and can still be entered. */
  smsSent: boolean;
  /** Seconds until another code may be texted. */
  resendInSeconds: number;
  /** Seconds until the next password try, after too many wrong ones. */
  passwordRetryInSeconds: number;
  /** Seconds until the next code try, after too many wrong ones. */
  codeRetryInSeconds: number;
  backupCodesLeft: number;
  /** Loosening filters needs a fresh code, even while unlocked. */
  strictMode: boolean;
  /** A fresh code was entered for strict mode and is still valid. */
  stepUpSecondsLeft: number;
  /** A fresh-code check is open (Strict mode dialog). */
  stepUpPending: boolean;
  /** The app locks itself after this long without input. */
  idleLockSeconds: number;
}

/** `notice` is a hint on success, e.g. "Couldn't reach Vonage. Use a backup code." */
export type LockResult =
  | { ok: true; status: LockStatus; notice?: string }
  | { ok: false; error: string; status: LockStatus };
export type LockCodesResult =
  | { ok: true; status: LockStatus; backupCodes: string[] }
  | { ok: false; error: string; status: LockStatus };

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 256;
export const BACKUP_CODE_COUNT = 8;
/** No 0/o, 1/l/i: easy to read off paper. */
export const BACKUP_CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const BACKUP_CODE_LENGTH = 8;
const BACKUP_CODE_PATTERN = new RegExp(`^[${BACKUP_CODE_ALPHABET}]{${BACKUP_CODE_LENGTH}}$`);
const SMS_CODE_PATTERN = /^\d{4,10}$/;
/** E.164: "+", country code (no leading 0), up to 15 digits in all. */
const E164_PATTERN = /^\+[1-9]\d{7,14}$/;

/** Error shown when strict mode blocks a change that needs a fresh code. */
export const STRICT_MODE_ERROR = 'Strict mode is on: loosening your filters needs a fresh code.';
export const LOCKED_ERROR = 'NutriGuard is locked.';

/** null if the password is fine, otherwise what's wrong with it. */
export function checkPassword(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (!password.trim()) return 'The password can’t be only spaces.';
  return null;
}

/** "+49 170 123-4567" or "0049 170…" → "+491701234567"; null if it isn't E.164. */
export function normalizePhone(raw: string): string | null {
  let phone = raw.trim().replace(/[\s().-]/g, '');
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`;
  return E164_PATTERN.test(phone) ? phone : null;
}

/** "+491701234567" → "+49 ••• ••67": enough to recognize your number, not to read it. */
export function maskPhone(phone: string): string {
  return `${phone.slice(0, 3)} ••• ••${phone.slice(-2)}`;
}

/** "ABCD-EFGH", "abcd efgh" → "abcdefgh"; null if it can't be a backup code. */
export function normalizeBackupCode(raw: string): string | null {
  const code = raw.trim().toLowerCase().replace(/[\s-]/g, '');
  return BACKUP_CODE_PATTERN.test(code) ? code : null;
}

/** "abcdefgh" → "abcd-efgh" for display. */
export function formatBackupCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function normalizeSmsCode(raw: string): string | null {
  const code = raw.trim().replace(/[\s-]/g, '');
  return SMS_CODE_PATTERN.test(code) ? code : null;
}

/** "45 s", "2 min" for countdowns. */
export function formatWait(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.ceil(seconds))} s`;
  return `${Math.ceil(seconds / 60)} min`;
}
