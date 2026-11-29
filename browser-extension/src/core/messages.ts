import type { BlockMode } from './block-mode';
import type { Platform, PostKind, PostSignal, Verdict } from './types';

/** Messages sent from the popup to the content script of the active tab. */
export type GuardRequest = { type: 'guard:status' };

/** Messages sent from the content script to the background service worker. */
export type SlmHealthRequest = { type: 'slm:health' };
export type SlmClassifyRequest = { type: 'slm:classify'; signal: PostSignal };
/** One frame of a playing video, as a JPEG data URL, for the bridge to read (POST /classify/frame). */
export interface FramePayload {
  /** Playback position the frame was taken at. */
  timeSec: number;
  /** `data:image/jpeg;base64,…`, downscaled (see FRAME_MAX_SIDE_PX). */
  image: string;
}
export type SlmFrameRequest = { type: 'slm:frame'; signal: PostSignal; frame: FramePayload };
export type BackgroundRequest = SlmHealthRequest | SlmClassifyRequest | SlmFrameRequest;

/** Matches the bridge's cap (768 KiB of image, base64-encoded) with room for the data-URL prefix. */
export const MAX_FRAME_DATA_URL_CHARS = 1_000_000;
const FRAME_DATA_URL_PREFIX = 'data:image/jpeg;base64,';

export interface SlmHealthResponse {
  online: boolean;
  model?: string;
  configVersion?: number;
  /** The desktop app's strict mode, as the local bridge reports it. */
  strictMode?: boolean;
  /** The desktop app is locked ("logged out"), as the local bridge reports it. */
  locked?: boolean;
  /** The bridge can read video frames (local OCR installed): sample Reels while they play. */
  frames?: boolean;
}

export type SlmClassifyResponse =
  | { ok: true; verdict: Verdict; model?: string; latencyMs?: number; configVersion?: number }
  | { ok: false };

/** `verdict: null` = the frame had nothing to read; keep the post's own verdict. */
export type SlmFrameResponse = { ok: true; verdict: Verdict | null } | { ok: false };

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

function isPostSignal(value: unknown): value is PostSignal {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Partial<PostSignal>;
  return (
    (s.platform === 'instagram' || s.platform === 'linkedin') &&
    (s.kind === 'post' || s.kind === 'reel') &&
    (s.author === null || typeof s.author === 'string') &&
    typeof s.caption === 'string' &&
    Array.isArray(s.altText) &&
    s.altText.every((entry) => typeof entry === 'string')
  );
}

function isFramePayload(value: unknown): value is FramePayload {
  if (typeof value !== 'object' || value === null) return false;
  const f = value as Partial<FramePayload>;
  return (
    typeof f.timeSec === 'number' &&
    Number.isFinite(f.timeSec) &&
    f.timeSec >= 0 &&
    f.timeSec <= 36_000 &&
    typeof f.image === 'string' &&
    f.image.length <= MAX_FRAME_DATA_URL_CHARS &&
    f.image.startsWith(FRAME_DATA_URL_PREFIX) &&
    f.image.length > FRAME_DATA_URL_PREFIX.length
  );
}

export function isBackgroundRequest(value: unknown): value is BackgroundRequest {
  if (typeof value !== 'object' || value === null) return false;
  const req = value as { type?: unknown; signal?: unknown; frame?: unknown };
  if (req.type === 'slm:health') return true;
  if (req.type === 'slm:classify') return isPostSignal(req.signal);
  if (req.type === 'slm:frame') return isPostSignal(req.signal) && isFramePayload(req.frame);
  return false;
}
