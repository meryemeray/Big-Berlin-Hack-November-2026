import { issueUnlockToken, verifyUnlockToken } from '../../../src/lib/partners/vonage.ts';
import {
  checkPassword,
  formatWait,
  type LockCodesResult,
  type LockPhase,
  type LockResult,
  type LockStatus,
  maskPhone,
  normalizePhone,
  normalizeSmsCode,
} from '../core/lock.ts';
import {
  backupCodesLeft,
  DEFAULT_SCRYPT,
  generateBackupCodes,
  generateSigningKey,
  hashBackupCodes,
  hashPassword,
  matchBackupCode,
  type PasswordHash,
  type ScryptParams,
  verifyPassword,
} from './lock-crypto.ts';
import type { BridgeLockFile, LockFile, LockPersistence } from './lock-store.ts';
import {
  type AttemptState,
  CODE_POLICY,
  freshAttempts,
  PASSWORD_POLICY,
  pruneSends,
  recordFailure,
  retryAfter,
  SMS_POLICY,
  sendRetryAfter,
} from './rate-limit.ts';
import { type Verifier, VerifyError, type VerifyErrorKind } from './verifier.ts';

export const DEFAULT_IDLE_LOCK_MS = 15 * 60_000;
/** How long one fresh code lets you loosen filters in strict mode. */
export const DEFAULT_STEP_UP_MS = 3 * 60_000;
/** Vonage keeps an SMS request open for 180 s; reuse one that is younger than this. */
const SMS_REUSE_MS = 150_000;
/** Vonage only cancels a request 30 s after it started. */
const SMS_CANCEL_AFTER_MS = 30_000;

/** The bridge treats the app as unlocked this long after the last renewal. */
const UNLOCK_LEASE_S = 90;
const LEASE_RENEW_MS = 30_000;

const STEP_UP_SCOPE = 'strict_mode_step_up';
const BRIDGE_SCOPE = 'bridge_diet';
const BRIDGE_TOKEN_TTL_S = 60;

/** Strict mode is stored with the filters (settings.json `diet.strictModeLocked`). */
export interface StrictModeStore {
  getStrictMode(): Promise<boolean>;
  setStrictMode(on: boolean): Promise<void>;
}

export interface BridgeLockSink {
  write(state: BridgeLockFile | null): Promise<void>;
}

export interface AppLockOptions {
  persistence: LockPersistence;
  verifier: Verifier;
  strictStore: StrictModeStore;
  bridgeLock: BridgeLockSink;
  idleLockMs?: number;
  stepUpMs?: number;
  scrypt?: ScryptParams;
  onChange?: (status: LockStatus) => void;
}

type Challenge = 'setup' | 'unlock' | 'step-up';

interface PendingSetup {
  password: PasswordHash;
  phone: string;
  signingKey: string;
}

interface SmsRequest {
  requestId: string;
  phone: string;
  sentAt: number;
}

type Ok = { ok: true; notice?: string };
type Fail = { ok: false; error: string };

/**
 * The local 2FA privacy lock, owned exclusively by the Electron main process.
 *
 * Why this exists:
 *   Content filters (ED recovery, mental-health presets, custom blocked words) are deeply personal.
 *   Every launch starts locked: password (scrypt) first, then a Vonage Verify v2 SMS code or a
 *   single-use offline backup code. While locked ("logged out"), the local bridge still receives
 *   signed filter syncs so browsing stays protected, while hiding settings from anyone on the PC.
 *   Wrong tries are rate-limited with exponential backoff persisted across restarts.
 */
export class AppLock {
  private file: LockFile | null = null;
  private phase: LockPhase = 'locked';
  private strict = false;
  private challenge: Challenge | null = null;
  private pendingSetup: PendingSetup | null = null;
  private sms: SmsRequest | null = null;
  private stepUp: { token: string; until: number } | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private leaseTimer: ReturnType<typeof setInterval> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  /** Monotonic counter incremented by lock() so an in-flight async verify can never unlock after lock(). */
  private lockEpoch = 0;

  private readonly idleLockMs: number;
  private readonly stepUpMs: number;
  private readonly scrypt: ScryptParams;

  constructor(private readonly options: AppLockOptions) {
    this.idleLockMs = options.idleLockMs ?? DEFAULT_IDLE_LOCK_MS;
    this.stepUpMs = options.stepUpMs ?? DEFAULT_STEP_UP_MS;
    this.scrypt = options.scrypt ?? DEFAULT_SCRYPT;
  }

  /** Loads lock.json; call once before anything else. */
  init(): Promise<LockStatus> {
    return this.run(async () => {
      const file = await this.options.persistence.load();
      this.file = file;
      this.strict = await this.options.strictStore.getStrictMode();
      if (file.credentials) {
        this.phase = 'locked';
      } else {
        this.phase = file.setupDismissed ? 'unlocked' : 'setup';
        // Strict mode without a lock could never be switched off again.
        if (this.strict) await this.writeStrict(false);
      }
      await this.syncBridge();
      return this.status();
    });
  }

  /** The filters and model pages may be used. */
  isOpen(): boolean {
    return this.file !== null && this.phase === 'unlocked';
  }

  get configured(): boolean {
    return Boolean(this.file?.credentials);
  }

  get strictMode(): boolean {
    return this.strict;
  }

  status(): LockStatus {
    const now = Date.now();
    const file = this.lockFile();
    const credentials = file.credentials;
    const phone = this.pendingSetup?.phone ?? credentials?.phone ?? null;
    const stepUpLeft = this.hasStepUp() && this.stepUp ? this.stepUp.until - now : 0;
    return {
      phase: this.phase,
      configured: Boolean(credentials),
      setupStep: this.phase === 'setup' ? (this.pendingSetup ? 'verify-phone' : 'details') : null,
      phoneHint: phone ? maskPhone(phone) : null,
      smsAvailable: this.options.verifier.available,
      smsSent: this.challenge !== null && this.liveSms(phone) !== null,
      resendInSeconds: seconds(
        sendRetryAfter(file.smsSentAt, now, SMS_POLICY, this.liveSms(phone) !== null),
      ),
      passwordRetryInSeconds: seconds(retryAfter(file.attempts.password, now)),
      codeRetryInSeconds: seconds(retryAfter(file.attempts.code, now)),
      backupCodesLeft: backupCodesLeft(credentials?.backupCodes),
      strictMode: this.strict,
      stepUpSecondsLeft: seconds(stepUpLeft),
      stepUpPending: this.challenge === 'step-up',
      idleLockSeconds: Math.round(this.idleLockMs / 1000),
    };
  }

  // ---- Setup ------------------------------------------------------------------

  /** From the App lock page: show the setup screen. */
  beginSetup(): Promise<LockResult> {
    return this.act(async () => {
      if (this.configured) return fail('The app lock is already set up.');
      if (this.phase !== 'unlocked') return fail('Finish the current step first.');
      this.phase = 'setup';
      this.pendingSetup = null;
      return ok();
    });
  }

  /** "Set up later": use the app without a lock until one is set up. */
  dismissSetup(): Promise<LockResult> {
    return this.act(async () => {
      if (this.configured || this.phase !== 'setup') return fail('Nothing to skip.');
      this.lockFile().setupDismissed = true;
      await this.save();
      this.resetChallenge();
      this.pendingSetup = null;
      this.phase = 'unlocked';
      return ok();
    });
  }

  /** Step 1: password and phone. Texts a code to confirm the number. */
  submitSetup(password: unknown, phone: unknown): Promise<LockResult> {
    return this.act(async () => {
      if (this.phase !== 'setup' || this.configured) return fail('The app lock is already set up.');
      if (typeof password !== 'string' || typeof phone !== 'string')
        return fail('Fill in both fields.');
      const problem = checkPassword(password);
      if (problem) return fail(problem);
      const number = normalizePhone(phone);
      if (!number) {
        return fail('Enter your number with country code, like +49 170 1234567.');
      }
      if (!this.options.verifier.available) {
        return fail(
          'Texting codes isn’t set up on this computer. Add VONAGE_API_KEY and VONAGE_API_SECRET to .env.local, then restart Sift.',
        );
      }
      const pending: PendingSetup = {
        password: await hashPassword(password, this.scrypt),
        phone: number,
        signingKey: generateSigningKey(),
      };
      this.challenge = 'setup';
      const sent = await this.sendSms(number, true);
      if (!sent.ok) {
        this.challenge = null;
        return sent;
      }
      this.pendingSetup = pending;
      return ok();
    });
  }

  /** Back from the code step to change the number or password. */
  cancelSetupStep(): Promise<LockResult> {
    return this.act(async () => {
      if (this.phase !== 'setup') return fail('Nothing to go back from.');
      this.pendingSetup = null;
      this.resetChallenge();
      return ok();
    });
  }

  /** Step 2: the texted code. On success the lock is saved and backup codes are shown once. */
  finishSetup(code: unknown): Promise<LockCodesResult> {
    return this.act(async () => {
      const pending = this.pendingSetup;
      if (this.phase !== 'setup' || !pending) return fail('Start the setup again.');
      const verified = await this.checkSms(code, pending.phone, pending.signingKey);
      if (!verified.ok) return verified;

      const backupCodes = generateBackupCodes();
      const file = this.lockFile();
      file.credentials = {
        password: pending.password,
        phone: pending.phone,
        backupCodes: await hashBackupCodes(backupCodes, this.scrypt),
        signingKey: pending.signingKey,
      };
      file.setupDismissed = false;
      file.attempts = { password: freshAttempts(), code: freshAttempts() };
      await this.save();
      this.pendingSetup = null;
      this.resetChallenge();
      this.phase = 'unlocked';
      this.restartIdleTimer();
      this.startLease();
      await this.syncBridge();
      return { ok: true, backupCodes };
    });
  }

  // ---- Unlock -----------------------------------------------------------------

  unlock(password: unknown): Promise<LockResult> {
    return this.act(async () => {
      const epoch = this.lockEpoch;
      const credentials = this.lockFile().credentials;
      if (this.phase !== 'locked' || !credentials)
        return fail('The app isn’t waiting for a password.');
      if (typeof password !== 'string' || !password) return fail('Enter your password.');
      const blocked = this.blocked('password');
      if (blocked) return blocked;
      if (!(await verifyPassword(password, credentials.password))) {
        return this.failAttempt('password', 'Wrong password.');
      }
      if (this.lockEpoch !== epoch) return fail('Sift was locked. Try again.');
      this.lockFile().attempts.password = freshAttempts();
      await this.save();
      if (this.lockEpoch !== epoch) return fail('Sift was locked. Try again.');
      this.phase = 'verify';
      this.challenge = 'unlock';
      this.restartIdleTimer();
      if (!this.options.verifier.available) {
        return ok('Texting codes isn’t set up on this computer. Use a backup code.');
      }
      // Text the code right away; reuse one that is still on its way (e.g. after a relaunch).
      const sent = await this.sendSms(credentials.phone, false);
      return sent.ok ? ok() : ok(sent.error);
    });
  }

  /** "Text me a code" / "Send a new code" for the current step. */
  sendCode(): Promise<LockResult> {
    return this.act(async () => {
      const phone = this.challengePhone();
      if (!phone) return fail('There’s nothing to send a code for.');
      return this.sendSms(phone, true);
    });
  }

  /** The second factor, for unlocking or for a strict-mode fresh code. */
  verifyCode(kind: unknown, code: unknown): Promise<LockResult> {
    return this.act(async () => {
      const epoch = this.lockEpoch;
      const credentials = this.lockFile().credentials;
      const forUnlock = this.challenge === 'unlock' && this.phase === 'verify';
      const forStepUp = this.challenge === 'step-up' && this.phase === 'unlocked';
      if (!credentials || (!forUnlock && !forStepUp)) return fail('No code is needed right now.');

      if (kind === 'sms') {
        const verified = await this.checkSms(code, credentials.phone, credentials.signingKey);
        if (!verified.ok) return verified;
      } else if (kind === 'backup') {
        const blocked = this.blocked('code');
        if (blocked) return blocked;
        const index =
          typeof code === 'string' ? await matchBackupCode(code, credentials.backupCodes) : -1;
        if (index < 0)
          return this.failAttempt('code', 'That backup code isn’t right or was already used.');
        // Single-use backup code: null out the slot and persist BEFORE granting unlock.
        credentials.backupCodes.hashes[index] = null;
        this.lockFile().attempts.code = freshAttempts();
        await this.save();
      } else {
        return fail('Unknown code type.');
      }

      // Guard against lock() firing while awaiting Vonage/scrypt: never unlock a locked app.
      if (this.lockEpoch !== epoch) return fail('Sift was locked. Unlock again.');

      this.resetChallenge();
      if (forUnlock) {
        this.phase = 'unlocked';
        this.startLease();
        await this.syncBridge();
      } else {
        const ttl = Math.round(this.stepUpMs / 1000);
        this.stepUp = {
          token: issueUnlockToken(STEP_UP_SCOPE, ttl, credentials.signingKey),
          until: Date.now() + this.stepUpMs,
        };
      }
      this.restartIdleTimer();
      const left = backupCodesLeft(credentials.backupCodes);
      return kind === 'backup' && left <= 2
        ? ok(
            `${left} backup ${left === 1 ? 'code' : 'codes'} left. Make new ones on the App lock page.`,
          )
        : ok();
    });
  }

  /** Locks right away (Lock now, idle, sleep, window closed). */
  lock(): void {
    if (!this.configured || this.phase === 'locked' || this.phase === 'setup') return;
    this.lockEpoch += 1;
    this.phase = 'locked';
    this.challenge = null;
    this.stepUp = null;
    this.clearIdleTimer();
    this.stopLease();
    void this.syncBridge(); // the bridge hides your filters and refuses changes from now on
    this.emit();
  }

  /** Locks and waits for `desktop-lock.json` to flush (`unlockedUntil: 0`) before app quit. */
  async lockAndFlush(): Promise<void> {
    if (this.configured && this.phase !== 'locked' && this.phase !== 'setup') {
      this.lockEpoch += 1;
      this.phase = 'locked';
      this.challenge = null;
      this.stepUp = null;
    }
    this.clearIdleTimer();
    this.stopLease();
    if (this.configured) {
      await this.syncBridge();
    }
  }

  /** The user did something in the window: push back the idle lock. */
  touch(): void {
    if (this.phase === 'unlocked' || this.phase === 'verify') this.restartIdleTimer();
  }

  // ---- Strict mode --------------------------------------------------------------

  /** Opens a fresh-code check while unlocked. Doesn't text yet: the user picks SMS or a backup code. */
  beginStepUp(): Promise<LockResult> {
    return this.act(async () => {
      if (!this.isOpen() || !this.configured) return fail('Set up the app lock first.');
      if (this.challenge !== 'step-up') this.resetChallenge();
      this.challenge = 'step-up';
      return ok();
    });
  }

  cancelStepUp(): Promise<LockResult> {
    return this.act(async () => {
      if (this.challenge === 'step-up') this.resetChallenge();
      return ok();
    });
  }

  /** A fresh code was entered in the last few minutes. */
  hasStepUp(): boolean {
    const key = this.file?.credentials?.signingKey;
    if (!this.stepUp || !key || this.phase !== 'unlocked') return false;
    return (
      Date.now() < this.stepUp.until &&
      verifyUnlockToken(this.stepUp.token, STEP_UP_SCOPE, key).valid
    );
  }

  /** On is always allowed; off needs a fresh code. */
  setStrictMode(on: unknown): Promise<LockResult> {
    return this.act(async () => {
      if (typeof on !== 'boolean') return fail('Choose on or off.');
      if (!this.isOpen() || !this.configured) return fail('Set up the app lock first.');
      if (!on && this.strict && !this.hasStepUp())
        return fail('Enter a fresh code to turn strict mode off.');
      await this.writeStrict(on);
      await this.syncBridge();
      return ok();
    });
  }

  newBackupCodes(): Promise<LockCodesResult> {
    return this.act(async () => {
      const epoch = this.lockEpoch;
      const credentials = this.lockFile().credentials;
      if (!this.isOpen() || !credentials) return fail('Set up the app lock first.');
      if (!this.hasStepUp()) return fail('Enter a fresh code first.');
      const backupCodes = generateBackupCodes();
      const hashed = await hashBackupCodes(backupCodes, this.scrypt);
      if (epoch !== this.lockEpoch || !this.isOpen()) {
        return fail('Sift was locked before new backup codes finished generating.');
      }
      credentials.backupCodes = hashed;
      await this.save();
      return { ok: true, backupCodes };
    });
  }

  /** Turns the app lock off (and strict mode with it). Needs a fresh code. */
  removeLock(): Promise<LockResult> {
    return this.act(async () => {
      if (!this.isOpen() || !this.configured) return fail('The app lock isn’t set up.');
      if (!this.hasStepUp()) return fail('Enter a fresh code first.');
      const file = this.lockFile();
      file.credentials = null;
      file.setupDismissed = true;
      file.attempts = { password: freshAttempts(), code: freshAttempts() };
      await this.save();
      await this.writeStrict(false);
      this.stepUp = null;
      this.sms = null;
      this.resetChallenge();
      this.clearIdleTimer();
      this.stopLease();
      await this.syncBridge();
      return ok();
    });
  }

  /**
   * Short-lived HMAC token checked by the local bridge before accepting filter/model changes
   * while locked or in strict mode. Intentionally minted even while `phase === 'locked'` so
   * BridgeKeeper can re-hydrate a restarted bridge with saved filters in the background without
   * exposing any filter data or signing key to the renderer.
   */
  bridgeToken(): string | null {
    const key = this.file?.credentials?.signingKey;
    return key ? issueUnlockToken(BRIDGE_SCOPE, BRIDGE_TOKEN_TTL_S, key) : null;
  }

  dispose(): void {
    this.clearIdleTimer();
    this.stopLease();
  }

  // ---- Internals ----------------------------------------------------------------

  /** One action at a time, so a double click can't race the rate limits. */
  private run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private act<R extends Ok | Fail>(task: () => Promise<R>): Promise<R & { status: LockStatus }> {
    return this.run(async () => {
      // No event here: the renderer gets the status in the answer. Events are for
      // changes nobody asked for (idle, sleep, window closed).
      const result = await task();
      return { ...result, status: this.status() };
    });
  }

  private lockFile(): LockFile {
    if (!this.file) throw new Error('AppLock.init() was not called.');
    return this.file;
  }

  private save(): Promise<void> {
    return this.options.persistence.save(this.lockFile());
  }

  private emit(status: LockStatus = this.status()): void {
    this.options.onChange?.(status);
  }

  private async writeStrict(on: boolean): Promise<void> {
    await this.options.strictStore.setStrictMode(on);
    this.strict = on;
  }

  private syncBridge(): Promise<void> {
    const key = this.file?.credentials?.signingKey;
    const unlockedUntil =
      this.phase === 'unlocked' ? Math.floor(Date.now() / 1000) + UNLOCK_LEASE_S : 0;
    return this.options.bridgeLock
      .write(key ? { version: 1, strictMode: this.strict, unlockedUntil, key } : null)
      .catch(() => undefined); // the bridge file is best effort; the app's own checks still apply
  }

  /** Renews the "unlocked" lease in the bridge file while the app is open. */
  private startLease(): void {
    this.stopLease();
    this.leaseTimer = setInterval(() => void this.syncBridge(), LEASE_RENEW_MS);
    this.leaseTimer.unref?.();
  }

  private stopLease(): void {
    if (this.leaseTimer) clearInterval(this.leaseTimer);
    this.leaseTimer = null;
  }

  private resetChallenge(): void {
    this.challenge = null;
  }

  private challengePhone(): string | null {
    if (this.challenge === 'setup') return this.pendingSetup?.phone ?? null;
    if (this.challenge === 'unlock' || this.challenge === 'step-up') {
      return this.file?.credentials?.phone ?? null;
    }
    return null;
  }

  private liveSms(phone: string | null): SmsRequest | null {
    if (!this.sms || !phone || this.sms.phone !== phone) return null;
    return Date.now() - this.sms.sentAt < SMS_REUSE_MS ? this.sms : null;
  }

  /** Texts a code, or (without `force`) keeps using one that's still on its way. */
  private async sendSms(phone: string, force: boolean): Promise<Ok | Fail> {
    const live = this.liveSms(phone);
    if (live && !force) return { ok: true };
    const file = this.lockFile();
    const now = Date.now();
    const wait = sendRetryAfter(file.smsSentAt, now, SMS_POLICY, live !== null);
    if (wait > 0) return fail(`You can ask for a new code in ${formatWait(wait / 1000)}.`);

    const { verifier } = this.options;
    if (this.sms && now - this.sms.sentAt >= SMS_CANCEL_AFTER_MS) {
      await verifier.cancel(this.sms.requestId);
    }
    try {
      const requestId = await verifier.start(phone);
      this.sms = { requestId, phone, sentAt: Date.now() };
    } catch (error) {
      return fail(this.smsError(error));
    }
    file.smsSentAt = [...pruneSends(file.smsSentAt, now, SMS_POLICY), now];
    await this.save();
    return { ok: true };
  }

  private async checkSms(code: unknown, phone: string, signingKey: string): Promise<Ok | Fail> {
    const blocked = this.blocked('code');
    if (blocked) return blocked;
    const sms = this.liveSms(phone) ?? (this.sms?.phone === phone ? this.sms : null);
    if (!sms) return fail('Ask for a code first.');
    const clean = typeof code === 'string' ? normalizeSmsCode(code) : null;
    if (!clean) return fail('Enter the code from the text message.');
    let outcome: Awaited<ReturnType<Verifier['check']>>;
    try {
      outcome = await this.options.verifier.check(sms.requestId, clean, signingKey);
    } catch (error) {
      return fail(this.smsError(error));
    }
    if (outcome === 'expired') {
      this.sms = null;
      // Vonage returns 410 ('expired') after 3 wrong tries too: record the failure locally
      // so repeated expired/wrong attempts cannot bypass the exponential backoff counter.
      return this.failAttempt(
        'code',
        'This code expired or was entered wrong too often. Send a new one.',
      );
    }
    if (outcome === 'wrong') return this.failAttempt('code', 'That code isn’t right.');
    this.sms = null;
    this.lockFile().attempts.code = freshAttempts();
    await this.save();
    return { ok: true };
  }

  private blocked(kind: 'password' | 'code'): Fail | null {
    const wait = retryAfter(this.lockFile().attempts[kind], Date.now());
    return wait > 0 ? fail(`Too many wrong tries. Try again in ${formatWait(wait / 1000)}.`) : null;
  }

  private async failAttempt(kind: 'password' | 'code', message: string): Promise<Fail> {
    const file = this.lockFile();
    const policy = kind === 'password' ? PASSWORD_POLICY : CODE_POLICY;
    const next: AttemptState = recordFailure(file.attempts[kind], Date.now(), policy);
    file.attempts[kind] = next;
    await this.save();
    const wait = retryAfter(next, Date.now());
    if (wait > 0) return fail(`${message} Too many wrong tries: wait ${formatWait(wait / 1000)}.`);
    const left = policy.freeTries - next.failures;
    if (left <= 2)
      return fail(`${message} ${left} more ${left === 1 ? 'try' : 'tries'} before a wait.`);
    return fail(message);
  }

  private smsError(error: unknown): string {
    const kind: VerifyErrorKind = error instanceof VerifyError ? error.kind : 'offline';
    const backup =
      this.challenge !== 'setup' && backupCodesLeft(this.file?.credentials?.backupCodes) > 0
        ? ' Or use a backup code.'
        : '';
    const messages: Record<VerifyErrorKind, string> = {
      'not-configured': 'Texting codes isn’t available right now.',
      offline: 'Couldn’t reach Vonage to text a code. Check your internet connection.',
      busy: 'A code is already on its way to your phone. Wait a few minutes before asking again.',
      'rate-limited': 'Vonage asked us to slow down. Try again in a minute.',
      rejected:
        'Vonage didn’t accept the request. Check the phone number (and your Vonage keys in .env.local, if you set your own).',
    };
    return `${messages[kind]}${backup}`;
  }

  private restartIdleTimer(): void {
    this.clearIdleTimer();
    if (!this.configured) return;
    this.idleTimer = setTimeout(() => this.lock(), this.idleLockMs);
    this.idleTimer.unref?.();
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }
}

function ok(notice?: string): Ok {
  return notice ? { ok: true, notice } : { ok: true };
}

function fail(error: string): Fail {
  return { ok: false, error };
}

function seconds(ms: number): number {
  return ms > 0 ? Math.ceil(ms / 1000) : 0;
}
