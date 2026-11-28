import type { BlockMode } from './block-mode';

/** Which popup switches are locked. Stricter choices always stay open. */
export interface PopupLocks {
  /** Going from Destroy back to Blur shows more. */
  blur: boolean;
  /** Turning ad blocking off shows more. */
  blockAds: boolean;
}

/**
 * In the desktop app's strict mode, loosening needs a fresh code there, so the popup
 * can't do it: Blur is locked while Destroy is on, and Block ads can't be switched off.
 */
export function popupLocks(strictMode: boolean, mode: BlockMode, blockAds: boolean): PopupLocks {
  return {
    blur: strictMode && mode === 'destroy',
    blockAds: strictMode && blockAds,
  };
}
