/**
 * ClickHouse Cloud Parameterized HTTP Client + Local Seed Fallback
 *
 * Security & OLAP Guardrails:
 *   - Strictly parameterized via ClickHouse `param_<name>` query bindings (0 SQL interpolation!)
 *   - Uses `async_insert=1&wait_for_async_insert=1` for single-event live inserts
 *   - Queries `feed_telemetry_hourly_agg` via `-Merge` combinators (`sumMerge`, `quantilesMerge`)
 *   - Falls back gracefully to `shared/fixtures/sample_macro_labels.json` when CLICKHOUSE_URL is unset
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  AnonymousTelemetryEvent,
  ContentFlag,
  MacroLabelResponse,
  NutriGrade,
} from "../../../shared/contracts.ts";
import { validateAnonymousTelemetry, validatePublicDomain } from "../../../shared/security.ts";

const CLICKHOUSE_TIMEOUT_MS = 10_000;
const MODULE_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

// Static SQL constants: target database is passed via ClickHouse's HTTP `database` query param
// so zero SQL string interpolation occurs anywhere in this client.
const INSERT_TELEMETRY_SQL = "INSERT INTO feed_telemetry_raw FORMAT JSONEachRow";

const OBSERVED_ROLLUP_SQL = `
SELECT
    grade,
    flag,
    sumMerge(total_events) AS events,
    quantilesMerge(0.5, 0.95)(latency_quantiles) AS lat_q
FROM feed_telemetry_hourly_agg
WHERE domain = {domain:String}
  AND hour_bucket >= now() - INTERVAL 30 DAY
GROUP BY grade, flag
ORDER BY events DESC
FORMAT JSON
`.trim();

function isSafeClickhouseUrl(raw: string): boolean {
  if (!raw || raw.length > 512) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "127.0.0.1" || host === "localhost") {
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    }
    if (parsed.protocol !== "https:") return false;
    return validatePublicDomain(host).ok;
  } catch {
    return false;
  }
}

export interface ClickHouseConfig {
  url?: string;
  user?: string;
  password?: string;
  database?: string;
  fetchImpl?: typeof fetch;
}

export interface ObservedDomainStats {
  totalEvents: number;
  gradeDistribution: Record<NutriGrade, number>;
  topFlags: Array<{ flag: ContentFlag; share: number }>;
  observedGrade: NutriGrade | null;
  p50LatencyMs: number;
  p95LatencyMs: number;
  querySql: string;
}

export function getObservedRollupSql(): string {
  return OBSERVED_ROLLUP_SQL;
}

export function computeObservedGrade(dist: Record<NutriGrade, number>): NutriGrade | null {
  const total = dist.A + dist.B + dist.C + dist.D + dist.E;
  if (total === 0) return null;
  const weighted =
    (dist.A * 95 + dist.B * 78 + dist.C * 60 + dist.D * 40 + dist.E * 15) / total;
  if (weighted >= 82) return "A";
  if (weighted >= 68) return "B";
  if (weighted >= 52) return "C";
  if (weighted >= 36) return "D";
  return "E";
}

function resolveConfig(cfg: ClickHouseConfig = {}) {
  const url = (cfg.url ?? process.env.CLICKHOUSE_URL ?? "").trim().replace(/\/+$/, "");
  if (url && !isSafeClickhouseUrl(url)) {
    throw new Error("CLICKHOUSE_URL must be an https:// public host or loopback URL without userinfo.");
  }
  const user = (cfg.user ?? process.env.CLICKHOUSE_USER ?? "default").trim();
  const password = cfg.password ?? process.env.CLICKHOUSE_PASSWORD ?? "";
  // Loopback `http://` is accepted for a local password-less ClickHouse only: Basic auth is just
  // base64, so a real password must never travel over plaintext, even to a local port.
  if (password && url.toLowerCase().startsWith("http://")) {
    throw new Error("Refusing to send CLICKHOUSE_PASSWORD over plaintext http://; use an https:// URL.");
  }
  const database = (cfg.database ?? process.env.CLICKHOUSE_DATABASE ?? "nutrilabel").trim();
  if (!/^[a-zA-Z0-9_]{1,64}$/.test(database)) {
    throw new Error("Invalid ClickHouse database identifier.");
  }
  return { url, user, password, database, fetchFn: cfg.fetchImpl ?? fetch };
}

function authHeader(user: string, password: string): string {
  return `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;
}

export function loadLocalSeedLabels(repoRoot?: string): MacroLabelResponse[] {
  const base = repoRoot ?? process.cwd();
  const candidates = [
    path.join(base, "shared", "fixtures", "sample_macro_labels.json"),
    path.join(base, "..", "shared", "fixtures", "sample_macro_labels.json"),
    path.join(MODULE_REPO_ROOT, "shared", "fixtures", "sample_macro_labels.json"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, "utf8")) as MacroLabelResponse[];
    }
  }
  return [];
}

export async function insertAnonymousTelemetry(
  rawPayload: unknown,
  cfg: ClickHouseConfig = {}
): Promise<{ accepted: boolean; storedIn: "clickhouse" | "local_noop"; event?: AnonymousTelemetryEvent; reason?: string }> {
  // Enforce the strict 7-field zero-PII privacy gate BEFORE checking network config so even
  // local_noop mode catches accidental text/author/userId leaks loudly.
  const checked = validateAnonymousTelemetry(rawPayload);
  if (!checked.ok) {
    return { accepted: false, storedIn: "local_noop", reason: checked.reason };
  }
  const ev = checked.event;
  const { url, user, password, database, fetchFn } = resolveConfig(cfg);
  if (!url) {
    return { accepted: true, storedIn: "local_noop", event: ev };
  }

  const row = {
    domain: ev.domain,
    grade: ev.grade,
    flag: ev.flag,
    action: ev.action,
    latency_ms: ev.latencyMs,
    model_version: ev.modelVersion,
    event_count: ev.count,
  };

  // `async_insert=1` batches single-event writes server-side to avoid MergeTree part explosion.
  const params = new URLSearchParams({
    database,
    query: INSERT_TELEMETRY_SQL,
    async_insert: "1",
    wait_for_async_insert: "1",
  });

  const res = await fetchFn(`${url}/?${params.toString()}`, {
    method: "POST",
    headers: {
      Authorization: authHeader(user, password),
      "Content-Type": "application/json",
    },
    body: `${JSON.stringify(row)}\n`,
    redirect: "error",
    signal: AbortSignal.timeout(CLICKHOUSE_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`ClickHouse telemetry insert failed with HTTP ${res.status}`);
  }
  return { accepted: true, storedIn: "clickhouse", event: ev };
}

export async function queryObservedDomainStats(
  rawDomain: string,
  cfg: ClickHouseConfig = {}
): Promise<ObservedDomainStats> {
  const checked = validatePublicDomain(rawDomain);
  if (!checked.ok || !checked.domain) {
    throw new Error(`Invalid domain: ${checked.reason ?? "blocked"}`);
  }
  const domain = checked.domain;
  const { url, user, password, database, fetchFn } = resolveConfig(cfg);

  const emptyDist: Record<NutriGrade, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };

  if (!url) {
    const seed = loadLocalSeedLabels().find((s) => s.domain === domain);
    const dist = seed?.observedBreakdown?.gradeDistribution ?? emptyDist;
    return {
      totalEvents: seed?.observedBreakdown?.totalEvents ?? 0,
      gradeDistribution: dist,
      topFlags: seed?.observedBreakdown?.topFlags ?? [],
      observedGrade: seed?.observedGrade ?? computeObservedGrade(dist),
      p50LatencyMs: 44,
      p95LatencyMs: 68,
      querySql: OBSERVED_ROLLUP_SQL,
    };
  }

  // Parameterized query binding via param_domain + database query param (zero string interpolation).
  const params = new URLSearchParams({
    database,
    param_domain: domain,
  });

  const res = await fetchFn(`${url}/?${params.toString()}`, {
    method: "POST",
    headers: {
      Authorization: authHeader(user, password),
      "Content-Type": "text/plain; charset=utf-8",
    },
    body: OBSERVED_ROLLUP_SQL,
    redirect: "error",
    signal: AbortSignal.timeout(CLICKHOUSE_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`ClickHouse rollup query failed with HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    data?: Array<{
      grade: NutriGrade;
      flag: ContentFlag;
      events: string | number;
      lat_q?: [number, number];
    }>;
  };

  const dist: Record<NutriGrade, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  const flagTotals = new Map<ContentFlag, number>();
  let totalEvents = 0;
  let p50Sum = 0;
  let p95Sum = 0;

  for (const row of json.data ?? []) {
    const count = Number(row.events) || 0;
    totalEvents += count;
    if (row.grade in dist) dist[row.grade] += count;
    if (row.flag !== "benign") {
      flagTotals.set(row.flag, (flagTotals.get(row.flag) ?? 0) + count);
    }
    if (Array.isArray(row.lat_q) && row.lat_q.length >= 2) {
      p50Sum += Number(row.lat_q[0]) * count;
      p95Sum += Number(row.lat_q[1]) * count;
    }
  }

  const topFlags = Array.from(flagTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([flag, cnt]) => ({
      flag,
      share: totalEvents > 0 ? Math.round((cnt / totalEvents) * 100) / 100 : 0,
    }));

  return {
    totalEvents,
    gradeDistribution: dist,
    topFlags,
    observedGrade: computeObservedGrade(dist),
    p50LatencyMs: totalEvents > 0 ? Math.round((p50Sum / totalEvents) * 10) / 10 : 0,
    p95LatencyMs: totalEvents > 0 ? Math.round((p95Sum / totalEvents) * 10) / 10 : 0,
    querySql: OBSERVED_ROLLUP_SQL,
  };
}
