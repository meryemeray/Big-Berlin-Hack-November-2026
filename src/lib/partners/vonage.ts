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
const E164_DIGITS_RE = /^\d{8,15}$/;
const OTP_CODE_RE = /^\d{4,10}$/;
const REQUEST_ID_RE = /^[a-zA-Z0-9-]{8,64}$/;

export function normalizePhoneE164(raw: string): string {
  const digits = raw.replace(/[\s+()-]/g, "");
  if (!E164_DIGITS_RE.test(digits)) {
    throw new Error("Phone number must be valid E.164 digits (8-15 digits, e.g. 491701234567).");
  }
  return digits;
}

function getAuthHeader(cfg: VonageConfig): string {
  const key = (cfg.apiKey ?? process.env.VONAGE_API_KEY ?? "").trim();
  const secret = (cfg.apiSecret ?? process.env.VONAGE_API_SECRET ?? "").trim();
  if (!key || !secret) {
    throw new Error("VONAGE_API_KEY and VONAGE_API_SECRET must be configured.");
  }
  return `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
}

function getHmacSecret(cfg: VonageConfig): string {
  const secret = (cfg.hmacSecret ?? process.env.STRICT_MODE_HMAC_SECRET ?? "").trim();
  if (!secret || secret.startsWith("REPLACE_")) {
    throw new Error("STRICT_MODE_HMAC_SECRET must be set to a random secret.");
  }
  return secret;
}

export function issueUnlockToken(scope: string, ttlSeconds: number, hmacSecret: string): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = Buffer.from(JSON.stringify({ scope, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", hmacSecret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyUnlockToken(
  token: string,
  expectedScope: string,
  hmacSecret: string
): { valid: boolean; reason?: string } {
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
    if (typeof decoded.exp !== "number" || decoded.exp < Math.floor(Date.now() / 1000)) {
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
  const brand = (cfg.brand ?? process.env.VONAGE_BRAND_NAME ?? "NutriGuard").slice(0, 18);
  const fetchFn = cfg.fetchImpl ?? fetch;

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
  if (!REQUEST_ID_RE.test(requestId)) {
    throw new Error("Invalid Vonage requestId.");
  }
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
  });
  return res.ok;
}
