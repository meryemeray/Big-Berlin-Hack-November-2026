import { describe, expect, it } from 'vitest';
import {
  checkPassword,
  formatBackupCode,
  formatWait,
  maskPhone,
  normalizeBackupCode,
  normalizePhone,
  normalizeSmsCode,
} from './lock.ts';

describe('lock helpers', () => {
  it('asks for a password of 8 to 256 characters', () => {
    expect(checkPassword('1234567')).toBe('Use at least 8 characters.');
    expect(checkPassword('        ')).toContain('only spaces');
    expect(checkPassword('x'.repeat(257))).toContain('at most');
    expect(checkPassword('correct horse')).toBeNull();
  });

  it('accepts E.164 numbers as people type them', () => {
    expect(normalizePhone('+49 170 123-4567')).toBe('+491701234567');
    expect(normalizePhone('0049 (170) 1234567')).toBe('+491701234567');
    expect(normalizePhone('0170 1234567')).toBeNull(); // no country code
    expect(normalizePhone('+0 170 1234567')).toBeNull();
    expect(normalizePhone('+49 170')).toBeNull();
  });

  it('shows only the country code and the last two digits', () => {
    expect(maskPhone('+491701234567')).toBe('+49 ••• ••67');
  });

  it('normalizes and formats backup and SMS codes', () => {
    expect(normalizeBackupCode(' ABCD-efgh ')).toBe('abcdefgh');
    expect(normalizeBackupCode('abcd-efg1')).toBeNull(); // 1 isn't in the alphabet
    expect(formatBackupCode('abcdefgh')).toBe('abcd-efgh');
    expect(normalizeSmsCode(' 4242 42 ')).toBe('424242');
    expect(normalizeSmsCode('12a4')).toBeNull();
  });

  it('formats waits', () => {
    expect(formatWait(0.2)).toBe('1 s');
    expect(formatWait(44.1)).toBe('45 s');
    expect(formatWait(90)).toBe('2 min');
  });
});
