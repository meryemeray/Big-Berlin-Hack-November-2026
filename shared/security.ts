/**
 * Security Guardrails shared by partner clients and telemetry pipelines (Aikido 0-vuln posture):
 *   1. Strict 17-vector public-domain SSRF validator (blocks private/loopback/metadata/hex/decimal/userinfo)
 *   2. Fail-closed Anonymous Telemetry privacy gate (rejects any raw text/author/userId payload)
 *
 * Why both gates fail closed:
 *   - Private social feeds and personal filter choices must NEVER leave the device.
 *   - Rejecting unknown telemetry keys loudly (rather than silently stripping them) guarantees
 *     any accidental caller regression attempting to log captions or authors is caught immediately.
 */

import type { AnonymousTelemetryEvent, ContentFlag, EnforceAction, NutriGrade } from "./contracts.ts";

const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const DECIMAL_OR_HEX_HOST_RE = /^(?:0x[0-9a-f]+|\d+)$/i;

const BLOCKED_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
]);

/**
 * Public wildcard-DNS services that resolve any name to the IP written inside it
 * (`10.0.0.1.nip.io`, `app.localtest.me` → 127.0.0.1). They pass a syntax check but reach
 * private addresses, so they are blocked by suffix.
 */
const WILDCARD_DNS_SUFFIXES = [
  "nip.io",
  "sslip.io",
  "xip.io",
  "traefik.me",
  "localtest.me",
  "lvh.me",
  "vcap.me",
  "lacolhost.com",
  "localhost.direct",
  "1u.ms",
];
/** A dotted or dashed IPv4 written into a hostname label run: `10.0.0.1.x.com`, `127-0-0-1.x.com`. */
const EMBEDDED_IPV4_RE = /(?:^|[.-])(?:\d{1,3}[.-]){3}\d{1,3}(?:[.-]|$)/;

export interface SafeDomainResult {
  ok: boolean;
  domain?: string;
  reason?: string;
}

/**
 * Validates user-supplied domain or https:// URL strictly against SSRF vectors.
 * Returns normalized public hostname (e.g. "instagram.com") or `{ ok: false, reason }`.
 *
 * Security boundary note:
 *   This is a syntactic pre-request gate paired with Tavily executing the remote crawl (our own
 *   backend never opens direct sockets to user-supplied domains, eliminating DNS-rebinding risk).
 */
export function validatePublicDomain(rawInput: string): SafeDomainResult {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 253) {
    return { ok: false, reason: "Domain is empty or too long." };
  }

  // Reject dangerous schemes, userinfo spoofing (`https://good.com@127.0.0.1`), and backslashes immediately.
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("file:") ||
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("ftp:") ||
    lower.includes("@") ||
    lower.includes("\\")
  ) {
    return { ok: false, reason: "Disallowed scheme or userinfo in domain input." };
  }

  let hostname: string;
  if (lower.startsWith("https://") || lower.startsWith("http://")) {
    if (lower.startsWith("http://")) {
      return { ok: false, reason: "Only https:// URLs or bare public domains are permitted." };
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.username || parsed.password || parsed.port) {
        return { ok: false, reason: "Credentials and explicit ports are disallowed." };
      }
      hostname = parsed.hostname.toLowerCase();
    } catch {
      return { ok: false, reason: "Malformed URL." };
    }
  } else {
    if (trimmed.includes("/") || trimmed.includes(":")) {
      return { ok: false, reason: "Bare domain must not contain paths or ports." };
    }
    hostname = lower;
  }

  hostname = hostname.replace(/^www\./, "").replace(/\.$/, "");

  // Reject loopback, cloud metadata endpoints, internal TLDs, IPv6/IPv4 literals, and integer/hex IPs.
  if (
    BLOCKED_HOSTS.has(hostname) ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".localhost") ||
    hostname.includes(":") ||
    DECIMAL_OR_HEX_HOST_RE.test(hostname) ||
    IPV4_RE.test(hostname)
  ) {
    return { ok: false, reason: "Private, loopback, IP-literal, or metadata host blocked." };
  }

  if (
    WILDCARD_DNS_SUFFIXES.some((suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`)) ||
    EMBEDDED_IPV4_RE.test(hostname)
  ) {
    return { ok: false, reason: "Wildcard-DNS or IP-embedding host blocked." };
  }

  if (!DOMAIN_RE.test(hostname)) {
    return { ok: false, reason: "Not a valid public domain name." };
  }

  return { ok: true, domain: hostname };
}

// Strict 7-field allowlist matching `clickhouse/schema.sql` and `clickhouse_sink.py`.
const ALLOWED_TELEMETRY_KEYS = new Set([
  "domain",
  "grade",
  "flag",
  "action",
  "latencyMs",
  "modelVersion",
  "count",
]);

const VALID_GRADES = new Set<NutriGrade>(["A", "B", "C", "D", "E"]);
const VALID_FLAGS = new Set<ContentFlag>([
  "scam_fomo",
  "dangerous_harm",
  "ed_body_trigger",
  "political_outrage_bait",
  "emotional_doom_manip",
  "dark_pattern_urgency",
  "benign",
]);
const VALID_ACTIONS = new Set<EnforceAction>(["allow", "warn", "blur", "skip"]);

/**
 * Enforces the strict zero-PII privacy contract on opt-in anonymous telemetry events.
 * Hard-rejects any payload carrying extra keys (text, caption, altText, author, userId, etc.)
 * and reconstructs a clean object from validated primitives to prevent prototype pollution.
 */
export function validateAnonymousTelemetry(
  payload: unknown
): { ok: true; event: AnonymousTelemetryEvent } | { ok: false; reason: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, reason: "Payload must be a JSON object." };
  }
  const rec = payload as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    if (!ALLOWED_TELEMETRY_KEYS.has(key)) {
      const safeKey = key.replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 32);
      return { ok: false, reason: `Privacy violation: disallowed field '${safeKey}'.` };
    }
  }

  const dom = typeof rec.domain === "string" ? validatePublicDomain(rec.domain) : { ok: false };
  if (!dom.ok || !dom.domain) {
    return { ok: false, reason: "Invalid domain in telemetry event." };
  }
  if (typeof rec.grade !== "string" || !VALID_GRADES.has(rec.grade as NutriGrade)) {
    return { ok: false, reason: "Invalid grade." };
  }
  if (typeof rec.flag !== "string" || !VALID_FLAGS.has(rec.flag as ContentFlag)) {
    return { ok: false, reason: "Invalid flag." };
  }
  if (typeof rec.action !== "string" || !VALID_ACTIONS.has(rec.action as EnforceAction)) {
    return { ok: false, reason: "Invalid action." };
  }
  if (typeof rec.latencyMs !== "number" || !Number.isFinite(rec.latencyMs) || rec.latencyMs < 0 || rec.latencyMs > 60000) {
    return { ok: false, reason: "Invalid latencyMs." };
  }
  // Allows `:` to match Ollama tags (`qwen3:0.6b`) and `:fallback` sentinels (`clickhouse_sink.py`).
  if (typeof rec.modelVersion !== "string" || !/^[a-zA-Z0-9._:-]{1,64}$/.test(rec.modelVersion)) {
    return { ok: false, reason: "Invalid modelVersion." };
  }
  if (typeof rec.count !== "number" || !Number.isInteger(rec.count) || rec.count < 1 || rec.count > 1000) {
    return { ok: false, reason: "Invalid count." };
  }

  return {
    ok: true,
    event: {
      domain: dom.domain,
      grade: rec.grade as NutriGrade,
      flag: rec.flag as ContentFlag,
      action: rec.action as EnforceAction,
      latencyMs: rec.latencyMs,
      modelVersion: rec.modelVersion,
      count: rec.count,
    },
  };
}
