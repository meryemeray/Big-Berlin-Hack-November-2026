import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hashBackupCodes, hashPassword } from './lock-crypto.ts';
import { BridgeLockWriter, emptyLockFile, LockFileStore, parseLockFile } from './lock-store.ts';

const FAST = { N: 2 ** 10, r: 8, p: 1 };

async function credentials() {
  return {
    password: await hashPassword('correct horse battery', FAST),
    phone: '+447700900123',
    backupCodes: await hashBackupCodes(['abcdefgh'], FAST),
    signingKey: 'a'.repeat(64),
  };
}

describe('lock.json', () => {
  it('round-trips and is only readable by the user', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ng-lock-'));
    const store = new LockFileStore(join(dir, 'lock.json'));
    expect(await store.load()).toEqual(emptyLockFile());
    const file = { ...emptyLockFile(), credentials: await credentials() };
    await store.save(file);
    expect(await store.load()).toEqual(file);
    if (process.platform !== 'win32') {
      expect(statSync(join(dir, 'lock.json')).mode & 0o777).toBe(0o600);
    }
  });

  it('keeps a broken file aside and starts over', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ng-lock-'));
    writeFileSync(join(dir, 'lock.json'), '{oops');
    expect(await new LockFileStore(join(dir, 'lock.json')).load()).toEqual(emptyLockFile());
    expect(readFileSync(join(dir, 'lock.json.corrupt'), 'utf8')).toBe('{oops');
  });

  it('refuses tampered hash parameters', async () => {
    const good = { ...emptyLockFile(), credentials: await credentials() };
    const weak = structuredClone(good);
    if (weak.credentials) weak.credentials.password.N = 2;
    expect(() => parseLockFile(JSON.parse(JSON.stringify(weak)))).toThrow('Unsafe');
    expect(() => parseLockFile({ ...good, version: 2 })).toThrow();
    expect(() =>
      parseLockFile({ ...good, credentials: { ...good.credentials, phone: 'nope' } }),
    ).toThrow();
  });
});

describe('bridge lock file', () => {
  it('writes strict mode and the key, and removes the file when the lock goes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ng-bridge-'));
    const path = join(dir, 'nested', 'desktop-lock.json');
    const writer = new BridgeLockWriter(path);
    await writer.write({ version: 1, strictMode: true, unlockedUntil: 0, key: 'a'.repeat(64) });
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
      version: 1,
      strictMode: true,
      unlockedUntil: 0,
      key: 'a'.repeat(64),
    });
    await writer.write(null);
    expect(() => statSync(path)).toThrow();
  });
});
