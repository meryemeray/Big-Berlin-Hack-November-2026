import { describe, expect, it } from 'vitest';
import { popupLocks, restriction } from './strict-mode';

describe('popupLocks', () => {
  it('locks nothing when the app is open and strict mode is off', () => {
    expect(popupLocks(false, 'destroy', true)).toEqual({ blur: false, blockAds: false });
  });

  it('locks only the looser choices', () => {
    expect(popupLocks(true, 'destroy', true)).toEqual({ blur: true, blockAds: true });
    // Blur → Destroy and ads off → on are stricter, so they stay open.
    expect(popupLocks(true, 'blur', false)).toEqual({ blur: false, blockAds: false });
  });
});

describe('restriction', () => {
  it('says why the popup is restricted', () => {
    expect(restriction(undefined)).toBeNull();
    expect(restriction({ strictMode: false, locked: false })).toBeNull();
    expect(restriction({ strictMode: true, locked: false })).toBe('strict');
    expect(restriction({ strictMode: true, locked: true })).toBe('locked');
    expect(restriction({ locked: true })).toBe('locked');
  });
});
