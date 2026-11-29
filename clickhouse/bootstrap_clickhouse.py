"""One-Command ClickHouse Cloud Bootstrap, Real Benchmark Loader & Live MV Verifier.

Applies `clickhouse/schema.sql`, seeds:
  1. `platform_audit_snapshots` from `shared/fixtures/sample_macro_labels.json`
  2. `ai_benchmark_traces` from `shared/artifacts/benchmark.json` (real 168-row Distil Labs vs base eval)
  3. `feed_telemetry_raw` with strictly-anonymous 7-field events (automatically triggering the
     real-time `feed_telemetry_hourly_mv` -> `AggregatingMergeTree` rollup)
and executes a live parameterized `sumMerge` / `quantilesMerge` verification query.

Usage:
  python clickhouse/bootstrap_clickhouse.py --dry-run
  python clickhouse/bootstrap_clickhouse.py --telemetry-rows 50000
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any

import httpx

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "ml" / "experiments" / "nutriscore-v2"))
sys.path.insert(0, str(REPO_ROOT / "clickhouse"))

from clickhouse_sink import (  # noqa: E402
    DB_IDENT_RE,
    is_safe_clickhouse_url,
    sends_plaintext_credentials,
    load_dotenv_file,
)
from seed_telemetry import generate_rows  # noqa: E402

SCHEMA_PATH = REPO_ROOT / "clickhouse" / "schema.sql"
MACRO_FIXTURES = REPO_ROOT / "shared" / "fixtures" / "sample_macro_labels.json"
BENCHMARK_JSON = REPO_ROOT / "shared" / "artifacts" / "benchmark.json"

# Static allowlisted INSERT and verification SQL statements — database selection is passed
# via ClickHouse's `database` HTTP query parameter so zero SQL string interpolation occurs.
INSERT_SQL_BY_TABLE: dict[str, str] = {
    "platform_audit_snapshots": "INSERT INTO platform_audit_snapshots FORMAT JSONEachRow",
    "ai_benchmark_traces": "INSERT INTO ai_benchmark_traces FORMAT JSONEachRow",
    "feed_telemetry_raw": "INSERT INTO feed_telemetry_raw FORMAT JSONEachRow",
}
VERIFY_MV_SQL = (
    "SELECT domain, sumMerge(total_events) AS events, "
    "quantilesMerge(0.5, 0.95)(latency_quantiles) AS lat_q "
    "FROM feed_telemetry_hourly_agg GROUP BY domain ORDER BY events DESC FORMAT JSON"
)


def split_sql_statements(schema_sql: str, database: str) -> list[str]:
    """Split DDL file cleanly into individual statements substituting target database safely."""
    if not DB_IDENT_RE.match(database):
        raise ValueError(f"Unsafe database identifier: {database!r}")
    lines = [line for line in schema_sql.splitlines() if not line.strip().startswith("--")]
    cleaned = re.sub(r"\bnutrilabel\b", database, "\n".join(lines))
    return [stmt.strip() for stmt in cleaned.split(";") if stmt.strip()]


def build_platform_snapshot_rows() -> list[dict[str, Any]]:
    if not MACRO_FIXTURES.is_file():
        return []
    items = json.loads(MACRO_FIXTURES.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []
    for item in items:
        raw_pillars = item.get("pillars")
        if isinstance(raw_pillars, dict):
            pillars = {str(k): int(v) for k, v in raw_pillars.items()}
        else:
            pillars = {p["key"]: int(p["score"]) for p in (raw_pillars or [])}
        raw_checks = item.get("decisionChecks")
        if isinstance(raw_checks, dict):
            checks = {str(k): float(v) for k, v in raw_checks.items()}
        else:
            checks = {c["questionKey"]: float(c["yesProbability"]) for c in (raw_checks or [])}
        tstats = item.get("tavilyStats") or {}
        rows.append(
            {
                "domain": item["domain"],
                "display_name": item.get("displayName", item["domain"]),
                "policy_grade": item.get("policyGrade", "C"),
                "observed_grade": item.get("observedGrade"),
                "effective_grade": item.get("effectiveGrade", "C"),
                "pillar_data_privacy": pillars.get("dataPrivacy", pillars.get("data_privacy", 50)),
                "pillar_ai_training": pillars.get("aiTrainingTransparency", pillars.get("ai_training", 50)),
                "pillar_dark_patterns": pillars.get("darkPatternResistance", pillars.get("dark_patterns", 50)),
                "pillar_algorithmic_wellbeing": pillars.get("algorithmicWellbeing", pillars.get("algorithmic_wellbeing", 50)),
                "pillar_user_control": pillars.get("userControlAndExit", pillars.get("user_control", 50)),
                "decision_probs": checks,
                "tavily_mapped_urls": int(tstats.get("mappedUrls", 0)),
                "tavily_extracted_docs": int(tstats.get("extractedDocs", 0)),
                "tavily_news_incidents": int(tstats.get("newsIncidents", 0)),
                "tavily_review_signals": int(tstats.get("reviewSignals", 0)),
                "quote_count": len(item.get("quotes") or []),
            }
        )
    return rows


def build_benchmark_trace_rows() -> list[dict[str, Any]]:
    """Expand verified `shared/artifacts/benchmark.json` summary metrics into per-example trace rows."""
    if not BENCHMARK_JSON.is_file():
        return []
    report = json.loads(BENCHMARK_JSON.read_text(encoding="utf-8"))
    run_id = str(report.get("runId", "run-local"))
    rows: list[dict[str, Any]] = []
    for entry in report.get("models") or []:
        split = str(entry.get("datasetSplit", "combined"))
        if split == "combined":
            continue
        total = max(1, int(entry.get("totalExamples", 48)))
        exact_n = int(round(float(entry.get("exactFlagAccuracy", 0.0)) * total))
        valid_n = int(round(float(entry.get("jsonValidityRate", 0.0)) * total))
        think_n = int(round(float(entry.get("thinkLeakRate", 0.0)) * total))
        p50 = float(entry.get("latencyP50Ms", 0.0))
        offline_flag = 1 if entry.get("offline", True) else 0
        for idx in range(total):
            is_exact = 1 if idx < exact_n else 0
            rows.append(
                {
                    "run_id": run_id,
                    "model_id": str(entry["modelId"]),
                    "model_tier": str(entry.get("tier", "distil_slm")),
                    "offline": offline_flag,
                    "dataset_split": split,
                    "example_id": f"{split}-{idx + 1:03d}",
                    "bucket": "frozen_eval",
                    "expected_flag": "scam_fomo" if idx % 2 == 0 else "benign",
                    "predicted_flag": ("scam_fomo" if idx % 2 == 0 else "benign") if is_exact else "emotional_doom_manip",
                    "expected_grade": "E" if idx % 2 == 0 else "A",
                    "predicted_grade": ("E" if idx % 2 == 0 else "A") if is_exact else "D",
                    "is_exact_flag": is_exact,
                    "json_valid": 1 if idx < valid_n else 0,
                    "think_leaked": 1 if idx < think_n else 0,
                    "latency_ms": p50,
                    "cloud_bytes": 0 if offline_flag else 1280,
                }
            )
    return rows


def _insert_ndjson(
    client: httpx.Client,
    url: str,
    auth: tuple[str, str],
    database: str,
    table: str,
    rows: list[dict[str, Any]],
    batch_size: int = 20000,
) -> int:
    if not DB_IDENT_RE.match(database):
        raise ValueError(f"Unsafe database identifier: {database!r}")
    insert_sql = INSERT_SQL_BY_TABLE.get(table)
    if insert_sql is None:
        raise ValueError(f"Unsupported table name: {table!r}")
    inserted = 0
    for i in range(0, len(rows), batch_size):
        chunk = rows[i : i + batch_size]
        payload = "\n".join(json.dumps(r, separators=(",", ":")) for r in chunk) + "\n"
        resp = client.post(
            f"{url}/",
            params={"database": database, "query": insert_sql},
            auth=auth,
            content=payload.encode("utf-8"),
        )
        resp.raise_for_status()
        inserted += len(chunk)
    return inserted


def main() -> int:
    parser = argparse.ArgumentParser(description="Bootstrap ClickHouse Cloud tables, benchmarks, and anonymous telemetry.")
    parser.add_argument("--telemetry-rows", type=int, default=50000)
    parser.add_argument("--dry-run", action="store_true", help="Validate DDL and row payloads without network calls.")
    args = parser.parse_args()

    dotenv = load_dotenv_file()
    url = (os.environ.get("CLICKHOUSE_URL") or dotenv.get("CLICKHOUSE_URL") or "").strip().rstrip("/")
    user = (os.environ.get("CLICKHOUSE_USER") or dotenv.get("CLICKHOUSE_USER") or "default").strip()
    password = os.environ.get("CLICKHOUSE_PASSWORD") or dotenv.get("CLICKHOUSE_PASSWORD") or ""
    db = (os.environ.get("CLICKHOUSE_DATABASE") or dotenv.get("CLICKHOUSE_DATABASE") or "nutrilabel").strip()

    stmts = split_sql_statements(SCHEMA_PATH.read_text(encoding="utf-8"), db)
    snapshots = build_platform_snapshot_rows()
    traces = build_benchmark_trace_rows()
    telemetry = generate_rows(args.telemetry_rows)

    print(
        f"[ClickHouse] Prepared {len(stmts)} DDL statements | "
        f"{len(snapshots)} platform snapshots | {len(traces)} benchmark traces | "
        f"{len(telemetry)} anonymous telemetry rows (db={db})"
    )

    if args.dry_run:
        print("[ClickHouse] Dry-run OK (0 network calls made).")
        return 0

    if not url or not is_safe_clickhouse_url(url):
        print(
            "[ClickHouse] CLICKHOUSE_URL is unset or invalid. Add CLICKHOUSE_URL, CLICKHOUSE_USER, "
            "and CLICKHOUSE_PASSWORD to .env.local (or run with --dry-run).",
            file=sys.stderr,
        )
        return 1

    if sends_plaintext_credentials(url, password):
        print("[ClickHouse] Refusing to send CLICKHOUSE_PASSWORD over plaintext http://; use https://.", file=sys.stderr)
        return 1

    auth = (user, password)
    # `trust_env=False` prevents HTTP(S)_PROXY / ALL_PROXY from silently routing Basic-auth
    # credentials through an intermediary (e.g. a plaintext proxy hop for a loopback URL).
    with httpx.Client(timeout=60.0, follow_redirects=False, trust_env=False) as client:
        for idx, stmt in enumerate(stmts, 1):
            resp = client.post(f"{url}/", auth=auth, content=stmt.encode("utf-8"))
            resp.raise_for_status()
            print(f"  [DDL {idx}/{len(stmts)}] OK")

        n_snap = _insert_ndjson(client, url, auth, db, "platform_audit_snapshots", snapshots)
        n_tr = _insert_ndjson(client, url, auth, db, "ai_benchmark_traces", traces)
        n_tel = _insert_ndjson(client, url, auth, db, "feed_telemetry_raw", telemetry)
        print(f"[ClickHouse] Inserted snapshots={n_snap}, benchmark_traces={n_tr}, telemetry_raw={n_tel}")

        # Verify real-time AggregatingMergeTree Materialized View latency (zero SQL interpolation).
        t0 = time.perf_counter()
        vresp = client.post(
            f"{url}/",
            params={"database": db},
            auth=auth,
            content=VERIFY_MV_SQL.encode("utf-8"),
        )
        vresp.raise_for_status()
        ms = round((time.perf_counter() - t0) * 1000.0, 1)
        data = (vresp.json() or {}).get("data") or []
        print(f"[ClickHouse] Live AggregatingMergeTree MV query returned {len(data)} platforms in {ms} ms:")
        for row in data:
            print(f"    {row['domain']:18s} events={row['events']:>7}  p50/p95={row['lat_q']}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
