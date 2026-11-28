import type { BlockMode } from './block-mode';

/** Which popup switches are locked. Stricter choices always stay open. */
export interface PopupLocks {
  /** Going from Destroy back to Blur shows more. */
  blur: boolean;
  /** Turning ad blocking off shows more. */
  blockAds: boolean;
}

/** Why the popup can't loosen anything right now, from the desktop app via the bridge. */
export type Restriction = 'locked' | 'strict' | null;

export function restriction(
  health: { strictMode?: boolean; locked?: boolean } | undefined,
): Restriction {
  if (health?.locked === true) return 'locked';
  if (health?.strictMode === true) return 'strict';
  return null;
}

/**
 * While the desktop app is locked ("logged out") or in strict mode, loosening needs the
 * app, so the popup can't do it: Blur is locked while Destroy is on, and Block ads can't be
 * switched off.
 */
export function popupLocks(restricted: boolean, mode: BlockMode, blockAds: boolean): PopupLocks {
  return {
    blur: restricted && mode === 'destroy',
    blockAds: restricted && blockAds,
  };
}
