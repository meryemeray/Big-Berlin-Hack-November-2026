import type { BlockMode } from './block-mode';
import type { Platform, PostKind, PostSignal, Verdict } from './types';

/** Messages sent from the popup to the content script of the active tab. */
export type GuardRequest = { type: 'guard:status' };

/** Messages sent from the content script to the background service worker. */
export type SlmHealthRequest = { type: 'slm:health' };
export type SlmClassifyRequest = { type: 'slm:classify'; signal: PostSignal };
export type BackgroundRequest = SlmHealthRequest | SlmClassifyRequest;

export interface SlmHealthResponse {
  online: boolean;
  model?: string;
  configVersion?: number;
  /** The desktop app's strict mode, as the local bridge reports it. */
  strictMode?: boolean;
  /** The desktop app is locked ("logged out"), as the local bridge reports it. */
  locked?: boolean;
}

export type SlmClassifyResponse =
  | { ok: true; verdict: Verdict; model?: string; latencyMs?: number; configVersion?: number }
  | { ok: false };

export interface GuardStatus {
  platform: Platform;
  /** What the current page is a feed of. */
  kind: PostKind;
  /** The blocking mode the tab is currently applying (blur or destroy). */
  mode: BlockMode;
  /** Whether sponsored posts are blocked, and how many were (included in blockedCount). */
  blockAds: boolean;
  adsBlocked: number;
  /** Feed items counted so far on this tab. */
  seenCount: number;
  blockedCount: number;
  everyNth: number;
  /** Active classifier engine: live local Distil Labs SLM or offline demo fallback. */
  engine: 'slm' | 'demo';
  modelName?: string;
}

export function isGuardRequest(value: unknown): value is GuardRequest {
  if (typeof value !== 'object' || value === null) return false;
  return (value as { type?: unknown }).type === 'guard:status';
}

export function isBackgroundRequest(value: unknown): value is BackgroundRequest {
  if (typeof value !== 'object' || value === null) return false;
  const type = (value as { type?: unknown }).type;
  return type === 'slm:health' || type === 'slm:classify';
}
