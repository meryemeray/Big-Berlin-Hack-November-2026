/**
 * Vonage Verify v2 SMS 2FA Client + Server-Signed HMAC Unlock Tokens
 *
 * Implements the 4-step Vonage hackathon rubric cleanly:
 *   1. Trigger      -> User clicks Unlock Strict Mental-Health Mode / Claim Label
 *   2. Delivery     -> POST https://api.nexmo.com/v2/verify (SMS channel, Basic Auth)
 *   3. Verification -> POST https://api.nexmo.com/v2/verify/{request_id}
 *   4. Result       -> Server issues short-lived HMAC-SHA256 unlock token (zero client bypass)
 */

import crypto from "node:crypto";

export interface VonageConfig {
  apiKey?: string;
  apiSecret?: string;
  brand?: string;
  hmacSecret?: string;
  fetchImpl?: typeof fetch;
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
  const [payload, providedSig] = parts;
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
    throw new Error(`Vonage Verify start failed with HTTP ${res.status}`);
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

  if (res.status === 400 || res.status === 401 || res.status === 410) {
    return { verified: false, status: "denied" };
  }
  if (!res.ok) {
    throw new Error(`Vonage Verify check failed with HTTP ${res.status}`);
  }
  const data = (await res.json()) as { status?: string };
  if (data.status !== "completed") {
    return { verified: false, status: String(data.status ?? "denied") };
  }

  const unlockToken = issueUnlockToken(scope, 900, getHmacSecret(cfg));
  return { verified: true, unlockToken, status: "completed" };
}
