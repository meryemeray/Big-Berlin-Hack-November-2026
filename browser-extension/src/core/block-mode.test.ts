import { describe, expect, it } from 'vitest';
import { DEFAULT_BLOCK_MODE, isBlockMode } from './block-mode';

describe('block mode', () => {
  it('defaults to blur', () => {
    expect(DEFAULT_BLOCK_MODE).toBe('blur');
  });

  it('accepts only known modes', () => {
    expect(isBlockMode('blur')).toBe(true);
    expect(isBlockMode('destroy')).toBe(true);
    expect(isBlockMode('hide')).toBe(false);
    expect(isBlockMode(undefined)).toBe(false);
    expect(isBlockMode(1)).toBe(false);
  });
});
