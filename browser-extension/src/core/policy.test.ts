import { describe, expect, it } from 'vitest';
import { BLOCK_EVERY_NTH, shouldBlock } from './policy';

describe('shouldBlock', () => {
  it('blocks every third item by default', () => {
    expect(BLOCK_EVERY_NTH).toBe(3);
    const blocked = Array.from({ length: 9 }, (_, i) => i + 1).filter((seq) => shouldBlock(seq));
    expect(blocked).toEqual([3, 6, 9]);
  });

  it('supports other intervals', () => {
    expect(shouldBlock(2, 2)).toBe(true);
    expect(shouldBlock(3, 2)).toBe(false);
  });

  it('never blocks invalid positions', () => {
    expect(shouldBlock(0)).toBe(false);
    expect(shouldBlock(-3)).toBe(false);
    expect(shouldBlock(3.5)).toBe(false);
  });
});
