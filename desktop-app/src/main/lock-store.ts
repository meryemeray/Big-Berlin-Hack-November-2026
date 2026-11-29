import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { normalizePhone } from '../core/lock.ts';
import type { BackupCodeHashes, PasswordHash } from './lock-crypto.ts';
import { type AttemptState, freshAttempts } from './rate-limit.ts';

export const LOCK_FILE_VERSION = 1;
const MAX_BACKUP_CODES = 32;
const MAX_SCRYPT_COST = 2 ** 20;

export interface LockCredentials {
  password: PasswordHash;
  /** E.164, e.g. "+491701234567". */
  phone: string;
  backupCodes: BackupCodeHashes;
  /** HMAC key for unlock tokens; the bridge gets a copy (see BridgeLockFile). */
  signingKey: string;
}

export interface LockFile {
  version: typeof LOCK_FILE_VERSION;
  credentials: LockCredentials | null;
  /** "Set up later" was chosen: open the app without a lock until one is set up. */
  setupDismissed: boolean;
  attempts: { password: AttemptState; code: AttemptState };
  /** When recent texts were sent (epoch ms), for the SMS rate limit. */
  smsSentAt: number[];
}

export function emptyLockFile(): LockFile {
  return {
    version: LOCK_FILE_VERSION,
    credentials: null,
    setupDismissed: false,
    attempts: { password: freshAttempts(), code: freshAttempts() },
    smsSentAt: [],
  };
}

/** Where lock state is kept. In memory for unit tests, a JSON file in the app. */
export interface LockPersistence {
  load(): Promise<LockFile>;
  save(file: LockFile): Promise<void>;
}

/**
 * lock.json in the app's user-data folder, written atomically with mode 0600. It holds
 * hashes only; plaintext passwords and backup codes are never written anywhere.
 */
export class LockFileStore implements LockPersistence {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async load(): Promise<LockFile> {
    let text: string;
    try {
      text = await readFile(this.filePath, 'utf8');
    } catch {
      return emptyLockFile();
    }
    try {
      return parseLockFile(JSON.parse(text));
    } catch {
      // Unreadable: keep it for debugging. Starting over means setting up a new lock.
      await rename(this.filePath, `${this.filePath}.corrupt`).catch(() => undefined);
      return emptyLockFile();
    }
  }

  save(file: LockFile): Promise<void> {
    const run = this.queue.then(() => writeAtomic(this.filePath, file));
    this.queue = run.catch(() => undefined);
    return run;
  }
}

/** Throws if the file doesn't have the expected shape. */
export function parseLockFile(raw: unknown): LockFile {
  if (!isRecord(raw) || raw.version !== LOCK_FILE_VERSION) throw new Error('Unknown lock file.');
  const file = emptyLockFile();
  file.setupDismissed = raw.setupDismissed === true;
  if (raw.credentials !== null && raw.credentials !== undefined) {
    file.credentials = parseCredentials(raw.credentials);
  }
  if (isRecord(raw.attempts)) {
    file.attempts.password = parseAttempts(raw.attempts.password);
    file.attempts.code = parseAttempts(raw.attempts.code);
  }
  if (Array.isArray(raw.smsSentAt)) {
    file.smsSentAt = raw.smsSentAt.filter(isFiniteNumber).slice(-20);
  }
  return file;
}

function parseCredentials(raw: unknown): LockCredentials {
  if (!isRecord(raw)) throw new Error('Bad credentials.');
  const phone = typeof raw.phone === 'string' ? normalizePhone(raw.phone) : null;
  if (!phone) throw new Error('Bad phone.');
  if (typeof raw.signingKey !== 'string' || !/^[0-9a-f]{64}$/.test(raw.signingKey)) {
    throw new Error('Bad signing key.');
  }
  if (!isRecord(raw.password) || typeof raw.password.hash !== 'string') {
    throw new Error('Bad password hash.');
  }
  if (
    !isRecord(raw.backupCodes) ||
    !Array.isArray(raw.backupCodes.hashes) ||
    raw.backupCodes.hashes.length > MAX_BACKUP_CODES
  ) {
    throw new Error('Bad backup codes.');
  }
  return {
    password: { ...parseScrypt(raw.password), hash: raw.password.hash },
    phone,
    backupCodes: {
      ...parseScrypt(raw.backupCodes),
      hashes: raw.backupCodes.hashes.map((hash) => (typeof hash === 'string' ? hash : null)),
    },
    signingKey: raw.signingKey,
  };
}

function parseScrypt(raw: Record<string, unknown>): Omit<PasswordHash, 'hash'> {
  const { N, r, p, salt } = raw;
  if (raw.algo !== 'scrypt' || typeof salt !== 'string' || salt.length < 8 || salt.length > 128) {
    throw new Error('Bad hash.');
  }
  if (!isFiniteNumber(N) || !isFiniteNumber(r) || !isFiniteNumber(p)) {
    throw new Error('Bad scrypt parameters.');
  }
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) {
    throw new Error('Bad scrypt parameters.');
  }
  // Refuse tampered scrypt costs: too weak to protect credentials, non-power-of-two N,
  // or excessive N*r memory products that could OOM the main process on launch.
  if (
    N < 2 ** 10 ||
    N > 2 ** 20 ||
    (N & (N - 1)) !== 0 ||
    r < 1 ||
    r > 32 ||
    p < 1 ||
    p > 16 ||
    N * r > MAX_SCRYPT_COST
  ) {
    throw new Error('Unsafe scrypt parameters.');
  }
  return { algo: 'scrypt', N, r, p, salt };
}

function parseAttempts(raw: unknown): AttemptState {
  if (!isRecord(raw)) return freshAttempts();
  return {
    failures: isFiniteNumber(raw.failures) ? Math.max(0, Math.floor(raw.failures)) : 0,
    blockedUntil: isFiniteNumber(raw.blockedUntil) ? raw.blockedUntil : 0,
  };
}

/**
 * What the local bridge reads (`~/.nutriguard/desktop-lock.json`, see ml/desktop_lock.py):
 * strict mode, whether the app is unlocked, and the key to check the app's signed requests.
 */
export interface BridgeLockFile {
  version: 1;
  strictMode: boolean;
  /**
   * Epoch seconds until which the app counts as unlocked; 0 while locked. The app renews
   * it while unlocked, so a quit or crashed app reads as locked ("logged out") soon after.
   */
  unlockedUntil: number;
  key: string;
}

export class BridgeLockWriter {
  /** Serialize concurrent lease renewals and lock() writes so a stale renewal never wins. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  write(state: BridgeLockFile | null): Promise<void> {
    const run = this.queue.then(async () => {
      if (state === null) {
        await rm(this.filePath, { force: true });
        return;
      }
      await writeAtomic(this.filePath, state);
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}

async function writeAtomic(filePath: string, data: unknown): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true, mode: 0o700 });
  // Unique temp file + exclusive creation (`wx`) prevents symlink attacks and concurrent rename races.
  const temp = `${filePath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(temp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    await rename(temp, filePath);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
