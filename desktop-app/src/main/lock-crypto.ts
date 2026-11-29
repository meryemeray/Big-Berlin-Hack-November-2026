import { randomBytes, randomInt, scrypt, type ScryptOptions, timingSafeEqual } from 'node:crypto';
import {
  BACKUP_CODE_ALPHABET,
  BACKUP_CODE_COUNT,
  BACKUP_CODE_LENGTH,
  normalizeBackupCode,
} from '../core/lock.ts';

/**
 * Cryptographic primitives for NutriGuard's 2FA Privacy Lock.
 * Why: filter rules reveal sensitive personal topics (e.g., ED recovery, mental health), so
 * credentials are hashed with OWASP-grade scrypt (NFKC-normalized to avoid Unicode surprises),
 * verified strictly with `timingSafeEqual`, and backup codes share one salt while scanning
 * every slot in constant time to prevent timing side-channels without 8× CPU cost.
 */
/** scrypt cost. N = 2^15, r = 8 is OWASP's minimum and takes ~50–100 ms on a laptop. */
export interface ScryptParams {
  N: number;
  r: number;
  p: number;
}

export const DEFAULT_SCRYPT: ScryptParams = { N: 2 ** 15, r: 8, p: 1 };
const KEY_LENGTH = 32;
const SALT_BYTES = 16;

/** What's stored for a password: never the password itself. */
export interface PasswordHash extends ScryptParams {
  algo: 'scrypt';
  salt: string;
  hash: string;
}

/** Backup codes share one salt, so checking a code costs one scrypt run, not eight. */
export interface BackupCodeHashes extends ScryptParams {
  algo: 'scrypt';
  salt: string;
  /** null once a code was used. */
  hashes: (string | null)[];
}

function derive(secret: string, salt: Buffer, params: ScryptParams): Promise<Buffer> {
  const options: ScryptOptions = {
    N: params.N,
    r: params.r,
    p: params.p,
    // Node's default (32 MiB) is exactly 128·N·r for N = 2^15, r = 8; leave headroom.
    maxmem: 256 * params.N * params.r,
  };
  return new Promise((resolve, reject) => {
    scrypt(secret.normalize('NFKC'), salt, KEY_LENGTH, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export async function hashPassword(
  password: string,
  params: ScryptParams = DEFAULT_SCRYPT,
): Promise<PasswordHash> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, params);
  return {
    algo: 'scrypt',
    ...params,
    salt: salt.toString('base64'),
    hash: key.toString('base64'),
  };
}

export async function verifyPassword(password: string, stored: PasswordHash): Promise<boolean> {
  const expected = Buffer.from(stored.hash, 'base64');
  const key = await derive(password, Buffer.from(stored.salt, 'base64'), stored);
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** Codes like "k7mq2xna", drawn uniformly from an alphabet without look-alike characters. */
export function generateBackupCodes(count = BACKUP_CODE_COUNT): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    let code = '';
    for (let i = 0; i < BACKUP_CODE_LENGTH; i += 1) {
      code += BACKUP_CODE_ALPHABET[randomInt(BACKUP_CODE_ALPHABET.length)];
    }
    codes.add(code);
  }
  return [...codes];
}

export async function hashBackupCodes(
  codes: string[],
  params: ScryptParams = DEFAULT_SCRYPT,
): Promise<BackupCodeHashes> {
  const salt = randomBytes(SALT_BYTES);
  const hashes = await Promise.all(
    codes.map(async (code) => (await derive(code, salt, params)).toString('base64')),
  );
  return { algo: 'scrypt', ...params, salt: salt.toString('base64'), hashes };
}

/** Index of the unused code that matches, or -1. Compares against every slot in constant time. */
export async function matchBackupCode(raw: string, stored: BackupCodeHashes): Promise<number> {
  const code = normalizeBackupCode(raw);
  if (!code) return -1;
  const key = await derive(code, Buffer.from(stored.salt, 'base64'), stored);
  let match = -1;
  stored.hashes.forEach((hash, index) => {
    if (hash === null) return;
    const expected = Buffer.from(hash, 'base64');
    if (expected.length === key.length && timingSafeEqual(expected, key) && match === -1) {
      match = index;
    }
  });
  return match;
}

export function backupCodesLeft(stored: BackupCodeHashes | null | undefined): number {
  return stored ? stored.hashes.filter((hash) => hash !== null).length : 0;
}

/** 256-bit key for the HMAC unlock tokens shared with the local bridge. */
export function generateSigningKey(): string {
  return randomBytes(32).toString('hex');
}
