/**
 * Vonage Verify v2 SMS 2FA Client + Server-Signed HMAC Unlock Tokens
 *
 * Implements the 4-step Vonage hackathon rubric cleanly:
 *   1. Trigger      -> User clicks Unlock Strict Mental-Health Mode / Claim Label
 *   2. Delivery     -> POST https://api.nexmo.com/v2/verify (SMS channel, Basic Auth)
 *   3. Verification -> POST https://api.nexmo.com/v2/verify/{request_id}
 *   4. Result       -> Server issues short-lived HMAC-SHA256 unlock token (zero client bypass)
 *
 * Response codes follow https://developer.vonage.com/en/api/verify.v2: start answers 202
 * (409 = a verification to this number is still running); check answers 200 "completed",
 * 400 wrong code, 404/410 request gone or too many wrong codes, 429 rate limited.
 */

import crypto from "node:crypto";

export interface VonageConfig {
  apiKey?: string;
  apiSecret?: string;
  brand?: string;
  hmacSecret?: string;
  fetchImpl?: typeof fetch;
  /** Lifetime of the unlock token issued after a successful check (default 900 s). */
  tokenTtlSeconds?: number;
}

/** A Vonage answer the caller may want to tell apart, e.g. 409 (code already on its way). */
export class VonageVerifyError extends Error {
  readonly status: number;

  // No parameter properties: scripts/test-partners.mjs runs this file with Node's type stripping.
  constructor(message: string, status: number) {
    super(message);
    this.name = "VonageVerifyError";
    this.status = status;
  }
}

const VONAGE_VERIFY_URL = "https://api.nexmo.com/v2/verify";
const VONAGE_TIMEOUT_MS = 12_000;
const E164_DIGITS_RE = /^[1-9]\d{7,14}$/;
const OTP_CODE_RE = /^\d{4,10}$/;
const REQUEST_ID_RE = /^[a-zA-Z0-9-]{8,64}$/;
const MIN_HMAC_SECRET_LENGTH = 16;
const MAX_TOKEN_LENGTH = 2048;

export function normalizePhoneE164(raw: string): string {
  const trimmed = raw.trim();
  let digits = trimmed.replace(/[\s+()-]/g, "");
  if (trimmed.startsWith("00") && digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  if (!E164_DIGITS_RE.test(digits)) {
    throw new Error("Phone number must be valid E.164 digits (8-15 digits without leading 0, e.g. +491701234567).");
  }
  return digits;
}

function getAuthHeader(cfg: VonageConfig): string {
  const key = (cfg.apiKey ?? process.env.VONAGE_API_KEY ?? "").trim();
  const secret = (cfg.apiSecret ?? process.env.VONAGE_API_SECRET ?? "").trim();
  if (!key || !secret || key.startsWith("REPLACE_") || secret.startsWith("REPLACE_")) {
    throw new Error("VONAGE_API_KEY and VONAGE_API_SECRET must be configured.");
  }
  return `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
}

function getHmacSecret(cfg: VonageConfig): string {
  const secret = (cfg.hmacSecret ?? process.env.STRICT_MODE_HMAC_SECRET ?? "").trim();
  if (secret.length < MIN_HMAC_SECRET_LENGTH || secret.startsWith("REPLACE_")) {
    throw new Error("STRICT_MODE_HMAC_SECRET must be set to a random secret (>= 16 chars).");
  }
  return secret;
}

/**
 * Mints a short-lived, scope-bound HMAC-SHA256 unlock token outside the UI/renderer so neither
 * a browser tab nor compromised UI code can bypass 2FA or reuse a token across unrelated scopes.
 */
export function issueUnlockToken(scope: string, ttlSeconds: number, hmacSecret: string): string {
  if (!hmacSecret || hmacSecret.length < MIN_HMAC_SECRET_LENGTH) {
    throw new Error("HMAC signing secret is missing or too short.");
  }
  if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
    throw new Error("Unlock token TTL must be a positive finite number.");
  }
  const exp = Math.floor(Date.now() / 1000) + Math.floor(ttlSeconds);
  const payload = Buffer.from(JSON.stringify({ scope, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", hmacSecret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

/**
 * Authenticate-then-decode token verification: checks the HMAC in constant time BEFORE JSON.parse
 * so untrusted payloads cannot trigger parser bugs or leak timing side-channels.
 */
export function verifyUnlockToken(
  token: string,
  expectedScope: string,
  hmacSecret: string
): { valid: boolean; reason?: string } {
  if (!token || token.length > MAX_TOKEN_LENGTH || !hmacSecret || hmacSecret.length < MIN_HMAC_SECRET_LENGTH) {
    return { valid: false, reason: "Malformed token." };
  }
  const parts = token.split(".");
  if (parts.length !== 2) return { valid: false, reason: "Malformed token." };
  const [payload = "", providedSig = ""] = parts;
  const expectedSig = crypto.createHmac("sha256", hmacSecret).update(payload).digest("base64url");

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: "Invalid signature." };
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      scope?: string;
      exp?: number;
    };
    if (decoded.scope !== expectedScope) return { valid: false, reason: "Scope mismatch." };
    if (
      typeof decoded.exp !== "number" ||
      !Number.isFinite(decoded.exp) ||
      decoded.exp < Math.floor(Date.now() / 1000)
    ) {
      return { valid: false, reason: "Token expired." };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: "Corrupt payload." };
  }
}

export async function startVerify2FA(
  rawPhone: string,
  cfg: VonageConfig = {}
): Promise<{ requestId: string; cooldownSeconds: number }> {
  const to = normalizePhoneE164(rawPhone);
  const brand = (cfg.brand ?? process.env.VONAGE_BRAND_NAME ?? "NutriGuard")
    .replace(/[/{}:$]/g, "")
    .trim()
    .slice(0, 18) || "NutriGuard";
  const fetchFn = cfg.fetchImpl ?? fetch;

  // Hard timeout + `redirect: "error"` prevent a stalled network from deadlocking the desktop
  // 2FA AppLock queue (keeping offline backup codes responsive) and stop Basic Auth redirect leaks.
  const res = await fetchFn(VONAGE_VERIFY_URL, {
    method: "POST",
    headers: {
      Authorization: getAuthHeader(cfg),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      brand,
      workflow: [{ channel: "sms", to }],
    }),
    redirect: "error",
    signal: AbortSignal.timeout(VONAGE_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new VonageVerifyError(`Vonage Verify start failed with HTTP ${res.status}`, res.status);
  }
  const data = (await res.json()) as { request_id?: string };
  if (!data.request_id) {
    throw new Error("Vonage Verify response missing request_id.");
  }
  return { requestId: data.request_id, cooldownSeconds: 45 };
}

export async function checkVerify2FA(
  requestId: string,
  code: string,
  scope = "strict_mode_unlock",
  cfg: VonageConfig = {}
): Promise<{ verified: boolean; unlockToken?: string; status: string }> {
  // Validate requestId before URL interpolation to prevent path traversal into `/v2/verify/...`.
  if (!REQUEST_ID_RE.test(requestId)) {
    throw new Error("Invalid Vonage requestId.");
  }
  // Reject malformed codes locally without burning Vonage's 3-attempt verification quota.
  const cleanCode = code.trim();
  if (!OTP_CODE_RE.test(cleanCode)) {
    return { verified: false, status: "invalid_code_format" };
  }

  const fetchFn = cfg.fetchImpl ?? fetch;
  const res = await fetchFn(`${VONAGE_VERIFY_URL}/${encodeURIComponent(requestId)}`, {
    method: "POST",
    headers: {
      Authorization: getAuthHeader(cfg),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ code: cleanCode }),
    redirect: "error",
    signal: AbortSignal.timeout(VONAGE_TIMEOUT_MS),
  });

  // 400: wrong code, the request stays open (Vonage allows 3 tries).
  if (res.status === 400) {
    return { verified: false, status: "denied" };
  }
  // 404: unknown or already finished request. 410: too many wrong codes, workflow ended.
  if (res.status === 404 || res.status === 410) {
    return { verified: false, status: "expired" };
  }
  if (res.status === 429) {
    return { verified: false, status: "rate_limited" };
  }
  if (!res.ok) {
    // 401/403 mean bad API credentials, not a wrong code: surface them as errors.
    throw new VonageVerifyError(`Vonage Verify check failed with HTTP ${res.status}`, res.status);
  }
  const data = (await res.json()) as { status?: string };
  if (data.status !== "completed") {
    return { verified: false, status: String(data.status ?? "denied") };
  }

  const unlockToken = issueUnlockToken(scope, cfg.tokenTtlSeconds ?? 900, getHmacSecret(cfg));
  return { verified: true, unlockToken, status: "completed" };
}

/**
 * Cancels a running verification (DELETE /v2/verify/{request_id}), so a new code can be
 * sent to the same number. Vonage only allows this 30 s after the start; callers should
 * treat a failure as "the old request is still running".
 */
export async function cancelVerify2FA(requestId: string, cfg: VonageConfig = {}): Promise<boolean> {
  if (!REQUEST_ID_RE.test(requestId)) return false;
  const fetchFn = cfg.fetchImpl ?? fetch;
  const res = await fetchFn(`${VONAGE_VERIFY_URL}/${encodeURIComponent(requestId)}`, {
    method: "DELETE",
    headers: { Authorization: getAuthHeader(cfg) },
    redirect: "error",
    signal: AbortSignal.timeout(VONAGE_TIMEOUT_MS),
  });
  return res.ok;
}
