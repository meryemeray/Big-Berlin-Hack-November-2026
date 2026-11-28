import { describe, expect, it } from 'vitest';
import { popupLocks } from './strict-mode';

describe('popupLocks', () => {
  it('locks nothing without strict mode', () => {
    expect(popupLocks(false, 'destroy', true)).toEqual({ blur: false, blockAds: false });
  });

  it('locks only the looser choices in strict mode', () => {
    expect(popupLocks(true, 'destroy', true)).toEqual({ blur: true, blockAds: true });
    // Blur → Destroy and ads off → on are stricter, so they stay open.
    expect(popupLocks(true, 'blur', false)).toEqual({ blur: false, blockAds: false });
  });
});
