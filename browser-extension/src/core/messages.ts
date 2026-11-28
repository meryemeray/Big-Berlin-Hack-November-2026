import type { BlockMode } from './block-mode';
import type { Platform, PostKind } from './types';

/** Messages sent from the popup to the content script of the active tab. */
export type GuardRequest = { type: 'guard:status' };

export interface GuardStatus {
  platform: Platform;
  /** What the current page is a feed of. */
  kind: PostKind;
  /** The mode the tab is currently applying. */
  mode: BlockMode;
  /** Feed items counted so far on this tab. */
  seenCount: number;
  blockedCount: number;
  everyNth: number;
}

export function isGuardRequest(value: unknown): value is GuardRequest {
  if (typeof value !== 'object' || value === null) return false;
  return (value as { type?: unknown }).type === 'guard:status';
}
