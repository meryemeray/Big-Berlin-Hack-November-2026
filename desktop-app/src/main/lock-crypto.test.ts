import { describe, expect, it } from 'vitest';
import { BACKUP_CODE_ALPHABET } from '../core/lock.ts';
import {
  backupCodesLeft,
  DEFAULT_SCRYPT,
  generateBackupCodes,
  generateSigningKey,
  hashBackupCodes,
  hashPassword,
  matchBackupCode,
  verifyPassword,
} from './lock-crypto.ts';

const FAST = { N: 2 ** 10, r: 8, p: 1 };

describe('password hashing', () => {
  it('stores a salted scrypt hash with its parameters, never the password', async () => {
    const stored = await hashPassword('correct horse battery');
    expect(stored).toMatchObject({ algo: 'scrypt', ...DEFAULT_SCRYPT });
    expect(Buffer.from(stored.salt, 'base64')).toHaveLength(16);
    expect(Buffer.from(stored.hash, 'base64')).toHaveLength(32);
    expect(JSON.stringify(stored)).not.toContain('correct horse');
    expect(await verifyPassword('correct horse battery', stored)).toBe(true);
  });

  it('rejects a wrong password', async () => {
    const stored = await hashPassword('correct horse battery', FAST);
    expect(await verifyPassword('correct horse batterY', stored)).toBe(false);
    expect(await verifyPassword('', stored)).toBe(false);
  });

  it('uses a new salt every time', async () => {
    const a = await hashPassword('same password', FAST);
    const b = await hashPassword('same password', FAST);
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });

  it('treats differently composed Unicode the same (NFKC)', async () => {
    const stored = await hashPassword('Müller-Lüdenscheidt', FAST);
    expect(await verifyPassword('Müller-Lüdenscheidt', stored)).toBe(true);
  });

  it('checks with the parameters it was stored with', async () => {
    const stored = await hashPassword('old cheap hash', FAST);
    expect(stored.N).toBe(1024);
    expect(await verifyPassword('old cheap hash', stored)).toBe(true);
  });
});

describe('backup codes', () => {
  it('makes 8 distinct codes from the unambiguous alphabet', () => {
    const codes = generateBackupCodes();
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    for (const code of codes) {
      expect(code).toHaveLength(8);
      for (const char of code) expect(BACKUP_CODE_ALPHABET).toContain(char);
    }
  });

  it('stores them hashed and finds the matching one, however it is typed', async () => {
    const codes = generateBackupCodes();
    const stored = await hashBackupCodes(codes, FAST);
    expect(JSON.stringify(stored)).not.toContain(codes[0]);
    const third = codes[2] ?? '';
    const typed = `${third.slice(0, 4).toUpperCase()} - ${third.slice(4)}`;
    expect(await matchBackupCode(typed, stored)).toBe(2);
    expect(await matchBackupCode('zzzz-zzzz', stored)).toBe(-1);
    expect(await matchBackupCode('not a code', stored)).toBe(-1);
  });

  it('never matches a used code', async () => {
    const codes = generateBackupCodes();
    const stored = await hashBackupCodes(codes, FAST);
    stored.hashes[0] = null;
    expect(await matchBackupCode(codes[0] ?? '', stored)).toBe(-1);
    expect(backupCodesLeft(stored)).toBe(7);
    expect(backupCodesLeft(null)).toBe(0);
  });

  it('makes a 256-bit signing key', () => {
    expect(generateSigningKey()).toMatch(/^[0-9a-f]{64}$/);
    expect(generateSigningKey()).not.toBe(generateSigningKey());
  });
});
