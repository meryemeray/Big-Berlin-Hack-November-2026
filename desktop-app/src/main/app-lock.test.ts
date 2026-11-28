import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyUnlockToken } from '../../../src/lib/partners/vonage.ts';
import type { LockStatus } from '../core/lock.ts';
import { AppLock, type AppLockOptions } from './app-lock.ts';
import { type BridgeLockFile, emptyLockFile, type LockFile, parseLockFile } from './lock-store.ts';
import { type CheckOutcome, type Verifier, VerifyError } from './verifier.ts';

const PASSWORD = 'correct horse battery';
const PHONE = '+44 7700 900123';
const CODE = '424242';
const FAST = { N: 2 ** 10, r: 8, p: 1 };

class FakeVerifier implements Verifier {
  available = true;
  offline = false;
  sent: string[] = [];
  cancelled: string[] = [];
  private next = 0;

  async start(phone: string): Promise<string> {
    if (this.offline) throw new VerifyError('offline');
    this.sent.push(phone);
    this.next += 1;
    return `request-${this.next}-0000`;
  }

  async check(requestId: string, code: string): Promise<CheckOutcome> {
    if (this.offline) throw new VerifyError('offline');
    if (requestId !== `request-${this.next}-0000`) return 'expired';
    return code === CODE ? 'ok' : 'wrong';
  }

  async cancel(requestId: string): Promise<void> {
    this.cancelled.push(requestId);
  }
}

/** lock.json round-tripped through JSON, like the real file. */
class MemoryPersistence {
  text = JSON.stringify(emptyLockFile());
  async load(): Promise<LockFile> {
    return parseLockFile(JSON.parse(this.text));
  }
  async save(file: LockFile): Promise<void> {
    this.text = JSON.stringify(file);
  }
}

interface Harness {
  lock: AppLock;
  verifier: FakeVerifier;
  persistence: MemoryPersistence;
  strict: { on: boolean };
  bridge: { last: BridgeLockFile | null };
  events: LockStatus[];
}

async function harness(
  shared: Partial<Pick<Harness, 'persistence' | 'strict' | 'bridge'>> = {},
  options: Partial<AppLockOptions> = {},
): Promise<Harness> {
  const verifier = new FakeVerifier();
  const persistence = shared.persistence ?? new MemoryPersistence();
  const strict = shared.strict ?? { on: false };
  const bridge = shared.bridge ?? { last: null };
  const events: LockStatus[] = [];
  const lock = new AppLock({
    persistence,
    verifier,
    scrypt: FAST,
    strictStore: {
      getStrictMode: async () => strict.on,
      setStrictMode: async (on) => {
        strict.on = on;
      },
    },
    bridgeLock: {
      write: async (state) => {
        bridge.last = state;
      },
    },
    onChange: (status) => events.push(status),
    ...options,
  });
  await lock.init();
  return { lock, verifier, persistence, strict, bridge, events };
}

/** First launch through to the backup codes. */
async function setUp(h: Harness): Promise<string[]> {
  expect((await h.lock.submitSetup(PASSWORD, PHONE)).ok).toBe(true);
  const done = await h.lock.finishSetup(CODE);
  if (!done.ok) throw new Error(done.error);
  return done.backupCodes;
}

/** A relaunch: a new AppLock on the same files. */
const relaunch = (h: Harness, options: Partial<AppLockOptions> = {}) =>
  harness({ persistence: h.persistence, strict: h.strict, bridge: h.bridge }, options);

async function unlock(h: Harness): Promise<void> {
  expect((await h.lock.unlock(PASSWORD)).ok).toBe(true);
  expect((await h.lock.verifyCode('sms', CODE)).ok).toBe(true);
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-11-28T20:00:00Z') });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('setup', () => {
  it('starts in setup with everything closed', async () => {
    const { lock } = await harness();
    expect(lock.status()).toMatchObject({
      phase: 'setup',
      configured: false,
      setupStep: 'details',
    });
    expect(lock.isOpen()).toBe(false);
  });

  it('checks the password and number before texting', async () => {
    const h = await harness();
    expect(await h.lock.submitSetup('short', PHONE)).toMatchObject({
      ok: false,
      error: 'Use at least 8 characters.',
    });
    expect(await h.lock.submitSetup(PASSWORD, '0170 123')).toMatchObject({ ok: false });
    expect(await h.lock.submitSetup(42, PHONE)).toMatchObject({ ok: false });
    expect(h.verifier.sent).toEqual([]);
  });

  it('confirms the phone by SMS, then saves hashes and shows backup codes once', async () => {
    const h = await harness();
    const started = await h.lock.submitSetup(PASSWORD, PHONE);
    expect(started.status).toMatchObject({
      setupStep: 'verify-phone',
      phoneHint: '+44 ••• ••23',
      smsSent: true,
    });
    expect(h.verifier.sent).toEqual(['+447700900123']);

    expect(await h.lock.finishSetup('111111')).toMatchObject({
      ok: false,
      error: 'That code isn’t right.',
    });
    const done = await h.lock.finishSetup(CODE);
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.backupCodes).toHaveLength(8);
    expect(done.status).toMatchObject({ phase: 'unlocked', configured: true, backupCodesLeft: 8 });

    expect(h.persistence.text).not.toContain(PASSWORD);
    for (const code of done.backupCodes) expect(h.persistence.text).not.toContain(code);
    expect(h.bridge.last).toMatchObject({ version: 1, strictMode: false });
  });

  it('needs Vonage keys to set up', async () => {
    const h = await harness();
    h.verifier.available = false;
    const result = await h.lock.submitSetup(PASSWORD, PHONE);
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.error).toContain('VONAGE_API_KEY');
  });

  it('"Set up later" opens the app and is remembered', async () => {
    const h = await harness();
    expect((await h.lock.dismissSetup()).status.phase).toBe('unlocked');
    expect(h.lock.isOpen()).toBe(true);
    const next = await relaunch(h);
    expect(next.lock.status()).toMatchObject({ phase: 'unlocked', configured: false });
  });
});

describe('unlock', () => {
  it('is locked on every launch: password, then the texted code', async () => {
    const h = await harness();
    await setUp(h);
    const next = await relaunch(h);
    expect(next.lock.status().phase).toBe('locked');
    expect(next.lock.isOpen()).toBe(false);

    expect(await next.lock.verifyCode('sms', CODE)).toMatchObject({ ok: false });
    expect(await next.lock.unlock('wrong password')).toMatchObject({
      ok: false,
      error: 'Wrong password.',
    });

    const step = await next.lock.unlock(PASSWORD);
    expect(step.status).toMatchObject({ phase: 'verify', smsSent: true });
    expect(next.verifier.sent).toEqual(['+447700900123']); // texted right away
    expect(next.lock.isOpen()).toBe(false);

    expect(await next.lock.verifyCode('sms', '000000')).toMatchObject({ ok: false });
    expect((await next.lock.verifyCode('sms', CODE)).status.phase).toBe('unlocked');
    expect(next.lock.isOpen()).toBe(true);
  });

  it('unlocks with a backup code when offline, each code once', async () => {
    const h = await harness();
    const codes = await setUp(h);
    const next = await relaunch(h);
    next.verifier.offline = true;
    const step = await next.lock.unlock(PASSWORD);
    expect(step).toMatchObject({ ok: true, status: { phase: 'verify', smsSent: false } });
    if (step.ok) expect(step.notice).toContain('Couldn’t reach Vonage');

    expect((await next.lock.verifyCode('backup', codes[0])).status.phase).toBe('unlocked');
    next.lock.lock();
    await next.lock.unlock(PASSWORD);
    expect(await next.lock.verifyCode('backup', codes[0])).toMatchObject({ ok: false });
    expect((await next.lock.verifyCode('backup', codes[1]?.toUpperCase())).ok).toBe(true);
    expect(next.lock.status().backupCodesLeft).toBe(6);
  });

  it('rate limits wrong passwords, also across a restart', async () => {
    const h = await harness();
    await setUp(h);
    let next = await relaunch(h);
    for (let i = 0; i < 4; i += 1) await next.lock.unlock('nope nope');
    const fifth = await next.lock.unlock('nope nope');
    expect(fifth).toMatchObject({ ok: false });
    if (!fifth.ok) expect(fifth.error).toContain('wait 30 s');

    // Even the right password waits.
    expect(await next.lock.unlock(PASSWORD)).toMatchObject({ ok: false });
    next = await relaunch(h);
    expect(next.lock.status().passwordRetryInSeconds).toBe(30);
    expect(await next.lock.unlock(PASSWORD)).toMatchObject({ ok: false });

    vi.advanceTimersByTime(30_000);
    expect((await next.lock.unlock(PASSWORD)).ok).toBe(true);
  });

  it('rate limits wrong codes (SMS and backup share the counter)', async () => {
    const h = await harness();
    await setUp(h);
    const next = await relaunch(h);
    await next.lock.unlock(PASSWORD);
    for (let i = 0; i < 3; i += 1) await next.lock.verifyCode('sms', '000000');
    await next.lock.verifyCode('backup', 'aaaa-aaaa');
    const fifth = await next.lock.verifyCode('backup', 'bbbb-bbbb');
    expect(fifth).toMatchObject({ ok: false });
    expect(next.lock.status().codeRetryInSeconds).toBe(30);
    expect(await next.lock.verifyCode('sms', CODE)).toMatchObject({ ok: false });
  });

  it('limits how often a new code can be texted', async () => {
    const h = await harness();
    await setUp(h);
    const next = await relaunch(h);
    await next.lock.unlock(PASSWORD);
    const again = await next.lock.sendCode();
    expect(again).toMatchObject({ ok: false });
    if (!again.ok) expect(again.error).toContain('new code in');

    vi.advanceTimersByTime(45_000);
    expect((await next.lock.sendCode()).ok).toBe(true);
    expect(next.verifier.cancelled).toHaveLength(1); // the old request is ended first
  });

  it('reuses a code that is still on its way after locking again', async () => {
    const h = await harness();
    await setUp(h);
    const next = await relaunch(h);
    await next.lock.unlock(PASSWORD);
    next.lock.lock();
    await next.lock.unlock(PASSWORD);
    expect(next.verifier.sent).toHaveLength(1);
    expect((await next.lock.verifyCode('sms', CODE)).ok).toBe(true);
  });
});

describe('relocking', () => {
  it('locks after 15 minutes without input', async () => {
    const h = await harness();
    await setUp(h);
    vi.advanceTimersByTime(14 * 60_000);
    h.lock.touch();
    vi.advanceTimersByTime(14 * 60_000);
    expect(h.lock.isOpen()).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(h.lock.isOpen()).toBe(false);
    expect(h.events.at(-1)?.phase).toBe('locked');
  });

  it('can be locked right away, and does nothing without a lock', async () => {
    const h = await harness();
    await h.lock.dismissSetup();
    h.lock.lock();
    expect(h.lock.isOpen()).toBe(true);

    const other = await harness();
    await setUp(other);
    other.lock.lock();
    expect(other.lock.status().phase).toBe('locked');
  });
});

describe('strict mode', () => {
  it('turns on freely and needs a fresh code to turn off', async () => {
    const h = await harness();
    const codes = await setUp(h);
    expect((await h.lock.setStrictMode(true)).ok).toBe(true);
    expect(h.strict.on).toBe(true);
    expect(h.bridge.last?.strictMode).toBe(true);

    expect(await h.lock.setStrictMode(false)).toMatchObject({ ok: false });
    expect(h.lock.hasStepUp()).toBe(false);

    await h.lock.beginStepUp();
    expect(h.lock.status().stepUpPending).toBe(true);
    expect((await h.lock.verifyCode('backup', codes[3])).ok).toBe(true);
    expect(h.lock.hasStepUp()).toBe(true);
    expect(h.lock.status().stepUpSecondsLeft).toBe(180);
    expect((await h.lock.setStrictMode(false)).ok).toBe(true);
    expect(h.bridge.last?.strictMode).toBe(false);
  });

  it('a fresh code lasts 3 minutes and ends when the app locks', async () => {
    const h = await harness();
    await setUp(h);
    await h.lock.beginStepUp();
    await h.lock.sendCode();
    await h.lock.verifyCode('sms', CODE);
    vi.advanceTimersByTime(179_000);
    expect(h.lock.hasStepUp()).toBe(true);
    vi.advanceTimersByTime(2_000);
    expect(h.lock.hasStepUp()).toBe(false);

    await h.lock.beginStepUp();
    vi.advanceTimersByTime(45_000);
    await h.lock.sendCode();
    await h.lock.verifyCode('sms', CODE);
    h.lock.lock();
    await unlock(h);
    expect(h.lock.hasStepUp()).toBe(false);
  });

  it('can’t stay on without a lock', async () => {
    const strict = { on: true };
    const h = await harness({ strict });
    expect(strict.on).toBe(false);
    expect(h.lock.strictMode).toBe(false);
  });

  it('signs bridge pushes with a short-lived token', async () => {
    const h = await harness();
    expect(h.lock.bridgeToken()).toBeNull();
    await setUp(h);
    const token = h.lock.bridgeToken() ?? '';
    const key = h.bridge.last?.key ?? '';
    expect(verifyUnlockToken(token, 'bridge_diet', key).valid).toBe(true);
    vi.advanceTimersByTime(61_000);
    expect(verifyUnlockToken(token, 'bridge_diet', key).valid).toBe(false);
  });
});

describe('logged out: what the bridge is told', () => {
  const nowS = () => Math.floor(Date.now() / 1000);

  it('reads as locked on launch and unlocked for 90 s after unlocking', async () => {
    const h = await harness();
    await setUp(h);
    expect(h.bridge.last?.unlockedUntil).toBe(nowS() + 90);
    const next = await relaunch(h);
    expect(next.bridge.last?.unlockedUntil).toBe(0);
    await unlock(next);
    expect(next.bridge.last?.unlockedUntil).toBe(nowS() + 90);
  });

  it('renews the lease while unlocked and drops it when locking', async () => {
    const h = await harness();
    await setUp(h);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(h.bridge.last?.unlockedUntil).toBe(nowS() + 90);
    h.lock.lock();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.bridge.last?.unlockedUntil).toBe(0);
    // No more renewals while locked: the bridge keeps hiding your filters.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.bridge.last?.unlockedUntil).toBe(0);
  });

  it('idle relock tells the bridge too', async () => {
    const h = await harness();
    await setUp(h);
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(h.lock.isOpen()).toBe(false);
    expect(h.bridge.last?.unlockedUntil).toBe(0);
  });
});

describe('backup codes and removing the lock', () => {
  it('new codes need a fresh code and replace the old ones', async () => {
    const h = await harness();
    const old = await setUp(h);
    expect(await h.lock.newBackupCodes()).toMatchObject({ ok: false });
    await h.lock.beginStepUp();
    await h.lock.verifyCode('backup', old[0]);
    const fresh = await h.lock.newBackupCodes();
    expect(fresh.ok && fresh.backupCodes).toHaveLength(8);
    h.lock.lock();
    await h.lock.unlock(PASSWORD);
    expect(await h.lock.verifyCode('backup', old[1])).toMatchObject({ ok: false });
  });

  it('removing the lock needs a fresh code and turns strict mode off', async () => {
    const h = await harness();
    const codes = await setUp(h);
    await h.lock.setStrictMode(true);
    expect(await h.lock.removeLock()).toMatchObject({ ok: false });
    await h.lock.beginStepUp();
    await h.lock.verifyCode('backup', codes[0]);
    expect((await h.lock.removeLock()).status).toMatchObject({
      phase: 'unlocked',
      configured: false,
    });
    expect(h.strict.on).toBe(false);
    expect(h.bridge.last).toBeNull();
    expect((await relaunch(h)).lock.status().phase).toBe('unlocked');
  });
});
