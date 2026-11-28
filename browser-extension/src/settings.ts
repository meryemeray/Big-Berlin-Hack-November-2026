import { storage } from 'wxt/utils/storage';
import { type BlockMode, DEFAULT_BLOCK_MODE, isBlockMode } from './core/block-mode';

/**
 * User settings, persisted in `browser.storage.local` and shared by the popup and every
 * content script. Changes propagate live to open tabs via `watch`.
 */
export const blockModeSetting = storage.defineItem<BlockMode>('local:blockMode', {
  fallback: DEFAULT_BLOCK_MODE,
});

/** Reads the mode, falling back to the default if storage holds something unexpected. */
export async function readBlockMode(): Promise<BlockMode> {
  const value = await blockModeSetting.getValue();
  return isBlockMode(value) ? value : DEFAULT_BLOCK_MODE;
}
