/**
 * Sift's hosted SMS relay for the desktop app lock (POST /api/verify).
 *
 * The Vonage key and secret live only in this Vercel project's environment, so the
 * desktop app can text codes without anyone setting up their own Vonage account. The
 * relay only reports what Vonage said; the desktop app mints its own unlock tokens with
 * its per-install key, which never leaves the computer.
 *
 * Body: { action: "start", phone } -> 200 { requestId }
 *       { action: "check", requestId, code } -> 200 { outcome: "ok" | "wrong" | "expired" }
 *       { action: "cancel", requestId } -> 200 { cancelled }
 * Errors: 400 bad input, 403 country not allowed, 409 code already on its way,
 *         429 slow down, 502 Vonage refused, 503 relay has no keys, 504 Vonage unreachable.
 */

import { randomBytes } from "node:crypto";
import {
  cancelVerify2FA,
  checkVerify2FA,
  normalizePhoneE164,
  startVerify2FA,
  type VonageConfig,
  VonageVerifyError,
} from "../../../src/lib/partners/vonage.js";

export type RelayErrorKind =
  | "bad-request"
  | "country-not-allowed"
  | "busy"
  | "rate-limited"
  | "rejected"
  | "not-configured"
  | "offline";

const ERROR_STATUS: Record<RelayErrorKind, number> = {
  "bad-request": 400,
  "country-not-allowed": 403,
  busy: 409,
  "rate-limited": 429,
  rejected: 502,
  "not-configured": 503,
  offline: 504,
};

const MAX_BODY_BYTES = 1024;
const REQUEST_ID_RE = /^[a-zA-Z0-9-]{8,64}$/;
const CODE_RE = /^\d{4,10}$/;

/**
 * Best-effort abuse limits (SMS pumping). They live in this function instance's memory,
 * so they reset on a cold start; Vonage's own fraud checks and 409s sit behind them.
 */
export const RELAY_LIMITS = {
  windowMs: 10 * 60_000,
  startsPerIp: 6,
  startsPerPhone: 4,
  checksPerIp: 30,
  maxTrackedKeys: 10_000,
} as const;

export interface RelayOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

type Handler = (request: Request) => Promise<Response>;

export function createVerifyHandler(options: RelayOptions = {}): Handler {
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const hits = new Map<string, number[]>();

  /** Counts a hit under `key`; false once `limit` hits fall inside the window. */
  const allow = (key: string, limit: number): boolean => {
    const t = now();
    const recent = (hits.get(key) ?? []).filter((at) => t - at < RELAY_LIMITS.windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    if (!hits.has(key) && hits.size >= RELAY_LIMITS.maxTrackedKeys) hits.clear();
    hits.set(key, [...recent, t]);
    return true;
  };

  return async (request) => {
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    // A JSON content type makes browsers preflight, which this relay never answers, so
    // other websites can't use it from a visitor's browser.
    if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
      return failure("bad-request");
    }
    const body = await readJson(request);
    if (!body) return failure("bad-request");

    const apiKey = usable(env.VONAGE_API_KEY);
    const apiSecret = usable(env.VONAGE_API_SECRET);
    if (!apiKey || !apiSecret) return failure("not-configured");
    const config: VonageConfig = {
      apiKey,
      apiSecret,
      brand: usable(env.VONAGE_BRAND_NAME) ?? "Sift",
      // The desktop app signs its own unlock token; this one is thrown away.
      hmacSecret: randomBytes(32).toString("hex"),
      fetchImpl: options.fetchImpl,
    };
    const ip = clientIp(request);

    try {
      switch (body.action) {
        case "start": {
          let phone: string;
          try {
            phone = normalizePhoneE164(String(body.phone ?? ""));
          } catch {
            return failure("bad-request");
          }
          if (!countryAllowed(phone, env.VERIFY_ALLOWED_COUNTRY_CODES)) {
            return failure("country-not-allowed");
          }
          if (!allow(`start-ip:${ip}`, RELAY_LIMITS.startsPerIp)) return failure("rate-limited");
          if (!allow(`start-phone:${phone}`, RELAY_LIMITS.startsPerPhone)) {
            return failure("rate-limited");
          }
          const { requestId } = await startVerify2FA(phone, config);
          return reply({ requestId });
        }

        case "check": {
          const requestId = String(body.requestId ?? "");
          const code = String(body.code ?? "").trim();
          if (!REQUEST_ID_RE.test(requestId) || !CODE_RE.test(code)) return failure("bad-request");
          if (!allow(`check-ip:${ip}`, RELAY_LIMITS.checksPerIp)) return failure("rate-limited");
          const result = await checkVerify2FA(requestId, code, "relay", config);
          if (result.status === "rate_limited") return failure("rate-limited");
          if (result.status === "expired") return reply({ outcome: "expired" });
          return reply({ outcome: result.verified ? "ok" : "wrong" });
        }

        case "cancel": {
          const requestId = String(body.requestId ?? "");
          if (!REQUEST_ID_RE.test(requestId)) return failure("bad-request");
          return reply({ cancelled: await cancelVerify2FA(requestId, config) });
        }

        default:
          return failure("bad-request");
      }
    } catch (error) {
      return failure(toKind(error));
    }
  };
}

function toKind(error: unknown): RelayErrorKind {
  if (error instanceof VonageVerifyError) {
    if (error.status === 409) return "busy";
    if (error.status === 429) return "rate-limited";
    return "rejected";
  }
  const offline =
    error instanceof TypeError ||
    (error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError"));
  return offline ? "offline" : "rejected";
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return null;
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function usable(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && !trimmed.startsWith("REPLACE_") ? trimmed : null;
}

/** Optional VERIFY_ALLOWED_COUNTRY_CODES, e.g. "49,43,41,44": dialing codes allowed to get texts. */
function countryAllowed(phoneDigits: string, list: string | undefined): boolean {
  const prefixes = (list ?? "")
    .split(",")
    .map((p) => p.trim().replace(/^\+/, ""))
    .filter((p) => /^\d{1,4}$/.test(p));
  return prefixes.length === 0 || prefixes.some((p) => phoneDigits.startsWith(p));
}

/** Vercel sets x-real-ip and x-forwarded-for itself, so callers can't spoof them. */
function clientIp(request: Request): string {
  return (
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

function reply(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function failure(kind: RelayErrorKind): Response {
  return new Response(JSON.stringify({ error: kind }), {
    status: ERROR_STATUS[kind],
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
