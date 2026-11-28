import { storage } from 'wxt/utils/storage';
import { type BlockMode, DEFAULT_BLOCK_MODE, isBlockMode } from './core/block-mode';

/**
 * User settings, persisted in `browser.storage.local` and shared by the popup and every
 * content script. Changes propagate live to open tabs via `watch`.
 */
export const blockModeSetting = storage.defineItem<BlockMode>('local:blockMode', {
  fallback: DEFAULT_BLOCK_MODE,
});

/** Block sponsored posts on Instagram and LinkedIn. On by default. */
export const blockAdsSetting = storage.defineItem<boolean>('local:blockAds', {
  fallback: true,
});

export async function readBlockAds(): Promise<boolean> {
  const value = await blockAdsSetting.getValue();
  return typeof value === 'boolean' ? value : true;
}

/** Reads the mode, falling back to the default if storage holds something unexpected. */
export async function readBlockMode(): Promise<BlockMode> {
  const value = await blockModeSetting.getValue();
  return isBlockMode(value) ? value : DEFAULT_BLOCK_MODE;
}
