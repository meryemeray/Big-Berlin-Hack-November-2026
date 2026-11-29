"""Privacy-Preserving ClickHouse Cloud Telemetry Sink & Real-Time OLAP Analytics Client.

Bridges NutriGuard's 100% offline on-device guard (Micro) with the Claims-vs.-Reality
Digital Nutrition Index in ClickHouse Cloud (Macro):

Privacy & Security Invariants (Aikido-clean):
  - ZERO PII leaves the device: strict 7-field allowlist (`domain`, `grade`, `flag`,
    `action`, `latency_ms`, `model_version`, `event_count`). Any text, caption, author,
    URL, or userId is rejected before queuing.
  - Opt-in only: network export stays OFF unless `NUTRIGUARD_CLICKHOUSE_TELEMETRY=1`
    (or explicitly toggled via `POST /admin/telemetry/opt-in`) AND `CLICKHOUSE_URL` is set.
  - Zero SQL interpolation: strict identifier validation + ClickHouse `param_*` bindings.
  - SSRF-safe endpoint check: allows only `https://` public hosts or loopback (`127.0.0.1` / `localhost`).
  - Never blocks `/classify` and degrades seamlessly to local in-memory + fixture analytics offline.
"""

from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
import urllib.parse
from collections import Counter, deque
from pathlib import Path
from typing import Any

import httpx

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[2]
MACRO_FIXTURES_PATH = REPO_ROOT / "shared" / "fixtures" / "sample_macro_labels.json"
BENCHMARK_ARTIFACT_PATH = REPO_ROOT / "shared" / "artifacts" / "benchmark.json"

DB_IDENT_RE = re.compile(r"^[a-zA-Z0-9_]{1,64}\Z")
MODEL_VERSION_RE = re.compile(r"^[a-zA-Z0-9._:-]{1,64}\Z")
DOMAIN_RE = re.compile(r"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\Z")
_IPV4_RE = re.compile(r"^\d{1,3}(?:\.\d{1,3}){3}\Z")
_BLOCKED_CLOUD_HOSTS = frozenset(
    {
        "localhost.localdomain",
        "ip6-localhost",
        "metadata.google.internal",
        "metadata.goog",
        "instance-data",
    }
)

VALID_GRADES = frozenset({"A", "B", "C", "D", "E"})
VALID_FLAGS = frozenset(
    {
        "scam_fomo",
        "dangerous_harm",
        "ed_body_trigger",
        "political_outrage_bait",
        "emotional_doom_manip",
        "dark_pattern_urgency",
        "benign",
    }
)
VALID_ACTIONS = frozenset({"allow", "warn", "blur", "skip"})
# Fail-closed 7-field privacy allowlist: rejecting unknown keys (instead of silently stripping)
# guarantees no accidental raw post text, author handle, URL, or user ID can ever leave the device.
ALLOWED_TELEMETRY_KEYS = frozenset(
    {"domain", "grade", "flag", "action", "latency_ms", "model_version", "event_count"}
)

PLATFORM_TO_DOMAIN: dict[str, str] = {
    "instagram": "instagram.com",
    "demo_instagram": "instagram.com",
    "linkedin": "linkedin.com",
    "demo_linkedin": "linkedin.com",
    "x": "x.com",
    "twitter": "x.com",
    "tiktok": "tiktok.com",
    "reddit": "reddit.com",
    "youtube": "youtube.com",
}

# Static SQL constants — the target database is passed separately via ClickHouse's HTTP
# `database` query parameter so there is zero string interpolation anywhere in SQL queries.
INSERT_TELEMETRY_SQL = "INSERT INTO feed_telemetry_raw FORMAT JSONEachRow"

OBSERVED_ROLLUP_ALL_SQL = """
SELECT
    domain,
    grade,
    flag,
    sumMerge(total_events) AS events,
    quantilesMerge(0.5, 0.95)(latency_quantiles) AS lat_q
FROM feed_telemetry_hourly_agg
WHERE hour_bucket >= now() - INTERVAL 30 DAY
GROUP BY domain, grade, flag
ORDER BY events DESC
LIMIT 500
FORMAT JSON
""".strip()

OBSERVED_ROLLUP_DOMAIN_SQL = """
SELECT
    domain,
    grade,
    flag,
    sumMerge(total_events) AS events,
    quantilesMerge(0.5, 0.95)(latency_quantiles) AS lat_q
FROM feed_telemetry_hourly_agg
WHERE hour_bucket >= now() - INTERVAL 30 DAY
  AND domain = {domain:String}
GROUP BY domain, grade, flag
ORDER BY events DESC
LIMIT 500
FORMAT JSON
""".strip()

BENCHMARK_SUMMARY_SQL = """
SELECT
    model_id,
    model_tier,
    dataset_split,
    count() AS rows,
    round(avg(is_exact_flag), 4) AS exact_acc,
    round(avg(json_valid), 4) AS json_valid,
    round(avg(think_leaked), 4) AS think_leak,
    round(quantile(0.5)(latency_ms), 2) AS p50_ms,
    round(quantile(0.95)(latency_ms), 2) AS p95_ms
FROM ai_benchmark_traces
GROUP BY model_id, model_tier, dataset_split
ORDER BY model_tier, model_id, dataset_split
FORMAT JSON
""".strip()


def load_dotenv_file(env_path: Path | None = None) -> dict[str, str]:
    """Read key=value pairs from `.env.local` without mutating unrelated process secrets."""
    target = env_path or (REPO_ROOT / ".env.local")
    loaded: dict[str, str] = {}
    if not target.is_file():
        return loaded
    try:
        for raw_line in target.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and val and not val.startswith("REPLACE_"):
                loaded[key] = val
    except OSError:
        return {}
    return loaded


def is_safe_clickhouse_url(raw_url: str) -> bool:
    """Allow HTTPS ClickHouse Cloud URLs or explicit loopback URLs for local Docker ClickHouse."""
    if not isinstance(raw_url, str):
        return False
    cleaned = raw_url.strip()
    if not cleaned or len(cleaned) > 512 or any(c in cleaned for c in ("\r", "\n", "\x00", " ")):
        return False
    try:
        parsed = urllib.parse.urlsplit(cleaned)
        _ = parsed.port
    except ValueError:
        return False
    if parsed.username is not None or parsed.password is not None:
        return False
    host = (parsed.hostname or "").lower()
    if not host:
        return False
    if host in ("127.0.0.1", "localhost"):
        return parsed.scheme in ("http", "https")
    if parsed.scheme != "https":
        return False
    # Block internal/metadata suffixes and IP literals to prevent SSRF via CLICKHOUSE_URL.
    if (
        host in _BLOCKED_CLOUD_HOSTS
        or host.endswith(".internal")
        or host.endswith(".local")
        or host.endswith(".localhost")
        or _IPV4_RE.match(host)
    ):
        return False
    return bool(DOMAIN_RE.match(host))


def sends_plaintext_credentials(url: str, password: str) -> bool:
    """True when a real password would travel over plaintext ``http://`` (loopback included).

    Basic auth is only base64, so a password must never be sent without TLS. Loopback ``http://``
    stays usable for a local, password-less ClickHouse (the Docker default).
    """
    return bool(password) and url.strip().lower().startswith("http://")


def normalize_platform_domain(platform: str | None) -> str | None:
    if not platform:
        return None
    cleaned = str(platform).strip().lower()
    if cleaned in PLATFORM_TO_DOMAIN:
        return PLATFORM_TO_DOMAIN[cleaned]
    cleaned = cleaned.removeprefix("https://").removeprefix("http://").removeprefix("www.").split("/")[0]
    if DOMAIN_RE.match(cleaned):
        return cleaned
    return None


def compute_observed_grade(dist: dict[str, int]) -> str | None:
    total = sum(int(dist.get(g, 0)) for g in ("A", "B", "C", "D", "E"))
    if total <= 0:
        return None
    weighted = (
        dist.get("A", 0) * 95
        + dist.get("B", 0) * 78
        + dist.get("C", 0) * 60
        + dist.get("D", 0) * 40
        + dist.get("E", 0) * 15
    ) / total
    if weighted >= 82:
        return "A"
    if weighted >= 68:
        return "B"
    if weighted >= 52:
        return "C"
    if weighted >= 36:
        return "D"
    return "E"


def sanitize_anonymous_event(payload: dict[str, Any]) -> tuple[dict[str, Any] | None, str]:
    """Strictly validate a 7-field zero-PII telemetry record matching `shared/security.ts`."""
    if not isinstance(payload, dict):
        return None, "Payload must be a JSON object."
    extra = set(payload.keys()) - ALLOWED_TELEMETRY_KEYS
    if extra:
        return None, f"Privacy violation: disallowed field(s) {sorted(extra)}"

    domain = normalize_platform_domain(str(payload.get("domain", "")))
    if not domain:
        return None, "Invalid or non-public domain."

    grade = str(payload.get("grade", "")).upper()
    if grade not in VALID_GRADES:
        return None, "Invalid grade."

    flag = str(payload.get("flag", ""))
    if flag not in VALID_FLAGS:
        return None, "Invalid flag."

    action = str(payload.get("action", ""))
    if action not in VALID_ACTIONS:
        return None, "Invalid action."

    try:
        latency_ms = float(payload.get("latency_ms", 0.0))
    except (TypeError, ValueError):
        return None, "Invalid latency_ms."
    if latency_ms < 0.0 or latency_ms > 60000.0:
        return None, "Out-of-range latency_ms."

    model_version = str(payload.get("model_version", "")).strip()
    if not MODEL_VERSION_RE.match(model_version):
        return None, "Invalid model_version."

    count_raw = payload.get("event_count", 1)
    if not isinstance(count_raw, int) or isinstance(count_raw, bool) or count_raw < 1 or count_raw > 1000:
        return None, "Invalid event_count."

    return (
        {
            "domain": domain,
            "grade": grade,
            "flag": flag,
            "action": action,
            "latency_ms": round(latency_ms, 2),
            "model_version": model_version,
            "event_count": count_raw,
        },
        "ok",
    )


def _percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = int(round((pct / 100.0) * (len(ordered) - 1)))
    return round(ordered[max(0, min(len(ordered) - 1, idx))], 2)


class ClickHouseAnalyticsManager:
    """Thread-safe local session stats + opt-in ClickHouse Cloud anonymous telemetry & OLAP queries."""

    def __init__(
        self,
        *,
        url: str | None = None,
        user: str | None = None,
        password: str | None = None,
        database: str | None = None,
        opt_in: bool | None = None,
        max_queue: int = 2000,
    ) -> None:
        dotenv = load_dotenv_file()
        raw_url = (url if url is not None else os.environ.get("CLICKHOUSE_URL") or dotenv.get("CLICKHOUSE_URL") or "").strip().rstrip("/")
        self.url = raw_url if is_safe_clickhouse_url(raw_url) else ""
        self.user = (user if user is not None else os.environ.get("CLICKHOUSE_USER") or dotenv.get("CLICKHOUSE_USER") or "default").strip()
        self.password = password if password is not None else (os.environ.get("CLICKHOUSE_PASSWORD") or dotenv.get("CLICKHOUSE_PASSWORD") or "")
        if sends_plaintext_credentials(self.url, self.password):
            # Fail closed: keep telemetry local rather than send the password without TLS.
            logging.getLogger(__name__).warning(
                "CLICKHOUSE_PASSWORD needs an https:// CLICKHOUSE_URL; remote ClickHouse sink disabled."
            )
            self.url = ""
        raw_db = (database if database is not None else os.environ.get("CLICKHOUSE_DATABASE") or dotenv.get("CLICKHOUSE_DATABASE") or "nutrilabel").strip()
        self.database = raw_db if DB_IDENT_RE.match(raw_db) else "nutrilabel"

        if opt_in is None:
            env_opt = (os.environ.get("NUTRIGUARD_CLICKHOUSE_TELEMETRY") or dotenv.get("NUTRIGUARD_CLICKHOUSE_TELEMETRY") or "").strip().lower()
            self.opt_in = env_opt in ("1", "true", "yes", "on")
        else:
            self.opt_in = bool(opt_in)

        self._lock = threading.Lock()
        self._queue: deque[dict[str, Any]] = deque(maxlen=max_queue)
        self._latencies: deque[float] = deque(maxlen=500)
        self._by_grade: Counter[str] = Counter()
        self._by_flag: Counter[str] = Counter()
        self._by_action: Counter[str] = Counter()
        self._by_domain: dict[str, dict[str, Any]] = {}
        self._total_classified = 0
        self._fast_path_skipped = 0
        self._cache_hits = 0
        self._ocr_hits = 0
        self._stt_hits = 0
        self._flushed_events = 0
        self._last_flush_ts: float | None = None
        self._last_flush_error: str | None = None
        self._last_sample_event: dict[str, Any] | None = None

    @property
    def configured(self) -> bool:
        return bool(self.url)

    def set_opt_in(self, enabled: bool) -> dict[str, Any]:
        with self._lock:
            self.opt_in = bool(enabled)
            if not self.opt_in:
                self._queue.clear()
        return self.status()

    def record_classification(
        self,
        *,
        platform: str | None,
        grade: str,
        flag: str,
        action: str,
        latency_ms: float,
        model_version: str,
        cache_hit: bool = False,
        fast_path: bool = False,
        ocr_chars: int = 0,
        stt_chars: int = 0,
    ) -> dict[str, Any] | None:
        """Record zero-PII aggregate stats locally and optionally enqueue for ClickHouse."""
        domain = normalize_platform_domain(platform)
        clean_model = re.sub(r"[^a-zA-Z0-9._:-]", "_", str(model_version or "unknown"))[:64]

        sanitized: dict[str, Any] | None = None
        if domain:
            sanitized, _ = sanitize_anonymous_event(
                {
                    "domain": domain,
                    "grade": grade,
                    "flag": flag,
                    "action": action,
                    "latency_ms": float(latency_ms),
                    "model_version": clean_model,
                    "event_count": 1,
                }
            )

        with self._lock:
            self._total_classified += 1
            self._by_grade[grade] += 1
            self._by_flag[flag] += 1
            self._by_action[action] += 1
            self._latencies.append(float(latency_ms))
            if cache_hit:
                self._cache_hits += 1
            if fast_path:
                self._fast_path_skipped += 1
            if ocr_chars > 0:
                self._ocr_hits += 1
            if stt_chars > 0:
                self._stt_hits += 1

            if sanitized is not None:
                self._last_sample_event = sanitized
                d_entry = self._by_domain.setdefault(
                    sanitized["domain"],
                    {"total": 0, "grades": Counter(), "flags": Counter(), "latencies": deque(maxlen=200)},
                )
                d_entry["total"] += 1
                d_entry["grades"][sanitized["grade"]] += 1
                if sanitized["flag"] != "benign":
                    d_entry["flags"][sanitized["flag"]] += 1
                d_entry["latencies"].append(sanitized["latency_ms"])

                if self.opt_in:
                    self._queue.append(sanitized)

        return sanitized

    def flush(self, *, client: httpx.Client | None = None, max_batch: int = 250) -> dict[str, Any]:
        """Flush queued strictly-anonymous 7-field events to ClickHouse Cloud via async_insert."""
        with self._lock:
            if not self.opt_in:
                return {"flushed": 0, "queued": len(self._queue), "status": "opt_in_disabled"}
            if not self.configured:
                return {"flushed": 0, "queued": len(self._queue), "status": "clickhouse_not_configured"}
            if not self._queue:
                return {"flushed": 0, "queued": 0, "status": "empty"}
            batch = [self._queue.popleft() for _ in range(min(len(self._queue), max_batch))]

        body = "\n".join(json.dumps(row, separators=(",", ":")) for row in batch) + "\n"
        params = {
            "database": self.database,
            "query": INSERT_TELEMETRY_SQL,
            "async_insert": "1",
            "wait_for_async_insert": "1",
        }
        try:
            if client is not None:
                resp = client.post(
                    f"{self.url}/",
                    params=params,
                    auth=(self.user, self.password),
                    content=body.encode("utf-8"),
                )
            else:
                with httpx.Client(timeout=4.0, follow_redirects=False, trust_env=False) as own_client:
                    resp = own_client.post(
                        f"{self.url}/",
                        params=params,
                        auth=(self.user, self.password),
                        content=body.encode("utf-8"),
                    )
            resp.raise_for_status()
        except Exception as exc:
            # Re-queue failed batch cleanly so offline periods never lose opt-in aggregates;
            # expose only a sanitized status/type label (never full URLs or auth context).
            safe_err = (
                f"HTTP {exc.response.status_code}"
                if isinstance(exc, httpx.HTTPStatusError)
                else type(exc).__name__
            )
            with self._lock:
                for row in reversed(batch):
                    self._queue.appendleft(row)
                self._last_flush_error = safe_err
            return {"flushed": 0, "queued": len(self._queue), "status": "error", "error": safe_err}

        with self._lock:
            self._flushed_events += len(batch)
            self._last_flush_ts = round(time.time(), 3)
            self._last_flush_error = None
            remaining = len(self._queue)
        return {"flushed": len(batch), "queued": remaining, "status": "ok"}

    @property
    def queued_count(self) -> int:
        with self._lock:
            return len(self._queue)

    def status(self) -> dict[str, Any]:
        with self._lock:
            lats = list(self._latencies)
            return {
                "clickhouseConfigured": self.configured,
                "clickhouseDatabase": self.database,
                "telemetryOptIn": self.opt_in,
                "queuedEvents": len(self._queue),
                "flushedEvents": self._flushed_events,
                "lastFlushTs": self._last_flush_ts,
                "lastFlushError": self._last_flush_error,
                "privacyGuarantee": "Strict 7-field allowlist only (domain, grade, flag, action, latency_ms, model_version, event_count). Zero post text, author, or user IDs.",
                "sampleAnonymousPayload": self._last_sample_event,
                "session": {
                    "totalClassified": self._total_classified,
                    "fastPathSkipped": self._fast_path_skipped,
                    "cacheHits": self._cache_hits,
                    "ocrHits": self._ocr_hits,
                    "sttHits": self._stt_hits,
                    "byGrade": {g: self._by_grade.get(g, 0) for g in ("A", "B", "C", "D", "E")},
                    "byFlag": dict(self._by_flag),
                    "byAction": dict(self._by_action),
                    "p50LatencyMs": _percentile(lats, 50),
                    "p95LatencyMs": _percentile(lats, 95),
                },
            }

    def query_platform_index(
        self,
        *,
        domain: str | None = None,
        client: httpx.Client | None = None,
    ) -> dict[str, Any]:
        """Query real-time AggregatingMergeTree rollups from ClickHouse (or offline local fallback)."""
        norm_domain = normalize_platform_domain(domain) if domain else None
        if domain and not norm_domain:
            raise ValueError("Invalid domain filter.")

        sql = OBSERVED_ROLLUP_DOMAIN_SQL if norm_domain else OBSERVED_ROLLUP_ALL_SQL

        if self.configured:
            params: dict[str, str] = {"database": self.database}
            if norm_domain:
                params["param_domain"] = norm_domain
            t0 = time.perf_counter()
            try:
                if client is not None:
                    resp = client.post(
                        f"{self.url}/",
                        params=params,
                        auth=(self.user, self.password),
                        content=sql.encode("utf-8"),
                        headers={"Content-Type": "text/plain; charset=utf-8"},
                    )
                else:
                    with httpx.Client(timeout=4.0, follow_redirects=False, trust_env=False) as own_client:
                        resp = own_client.post(
                            f"{self.url}/",
                            params=params,
                            auth=(self.user, self.password),
                            content=sql.encode("utf-8"),
                            headers={"Content-Type": "text/plain; charset=utf-8"},
                        )
                resp.raise_for_status()
                payload = resp.json()
                query_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                return self._aggregate_clickhouse_rows(payload.get("data") or [], sql=sql, query_ms=query_ms)
            except Exception as exc:
                safe_err = (
                    f"HTTP {exc.response.status_code}"
                    if isinstance(exc, httpx.HTTPStatusError)
                    else type(exc).__name__
                )
                return self._offline_platform_fallback(norm_domain=norm_domain, sql=sql, error=safe_err)

        return self._offline_platform_fallback(norm_domain=norm_domain, sql=sql, error=None)

    def _aggregate_clickhouse_rows(
        self,
        rows: list[dict[str, Any]],
        *,
        sql: str,
        query_ms: float,
    ) -> dict[str, Any]:
        grouped: dict[str, dict[str, Any]] = {}
        for row in rows:
            dom = str(row.get("domain", ""))
            if not dom:
                continue
            entry = grouped.setdefault(
                dom,
                {
                    "domain": dom,
                    "totalEvents": 0,
                    "gradeDistribution": {g: 0 for g in ("A", "B", "C", "D", "E")},
                    "flagTotals": Counter(),
                    "p50Sum": 0.0,
                    "p95Sum": 0.0,
                },
            )
            cnt = int(row.get("events") or 0)
            entry["totalEvents"] += cnt
            grade = str(row.get("grade", ""))
            if grade in entry["gradeDistribution"]:
                entry["gradeDistribution"][grade] += cnt
            flag = str(row.get("flag", ""))
            if flag and flag != "benign":
                entry["flagTotals"][flag] += cnt
            lat_q = row.get("lat_q")
            if isinstance(lat_q, list) and len(lat_q) >= 2 and lat_q[0] is not None and lat_q[1] is not None:
                entry["p50Sum"] += float(lat_q[0]) * cnt
                entry["p95Sum"] += float(lat_q[1]) * cnt

        platforms = []
        for dom, e in sorted(grouped.items(), key=lambda kv: kv[1]["totalEvents"], reverse=True):
            tot = e["totalEvents"]
            top_flags = [
                {"flag": fl, "share": round(c / tot, 3) if tot else 0.0}
                for fl, c in e["flagTotals"].most_common(3)
            ]
            platforms.append(
                {
                    "domain": dom,
                    "totalEvents": tot,
                    "observedGrade": compute_observed_grade(e["gradeDistribution"]),
                    "gradeDistribution": e["gradeDistribution"],
                    "topFlags": top_flags,
                    "p50LatencyMs": round(e["p50Sum"] / tot, 1) if tot else 0.0,
                    "p95LatencyMs": round(e["p95Sum"] / tot, 1) if tot else 0.0,
                }
            )

        return {
            "source": "clickhouse-live",
            "database": self.database,
            "queryMs": query_ms,
            "querySql": sql,
            "platforms": platforms,
        }

    def _offline_platform_fallback(
        self,
        *,
        norm_domain: str | None,
        sql: str,
        error: str | None,
    ) -> dict[str, Any]:
        seed_map: dict[str, dict[str, Any]] = {}
        if MACRO_FIXTURES_PATH.is_file():
            try:
                for item in json.loads(MACRO_FIXTURES_PATH.read_text(encoding="utf-8")):
                    dom = item.get("domain")
                    if not dom or (norm_domain and dom != norm_domain):
                        continue
                    obs = item.get("observedBreakdown") or {}
                    dist = {g: int((obs.get("gradeDistribution") or {}).get(g, 0)) for g in ("A", "B", "C", "D", "E")}
                    seed_map[dom] = {
                        "domain": dom,
                        "displayName": item.get("displayName", dom),
                        "policyGrade": item.get("policyGrade"),
                        "effectiveGrade": item.get("effectiveGrade"),
                        "totalEvents": int(obs.get("totalEvents", sum(dist.values()))),
                        "observedGrade": item.get("observedGrade") or compute_observed_grade(dist),
                        "gradeDistribution": dist,
                        "topFlags": list(obs.get("topFlags") or []),
                        "p50LatencyMs": 44.0,
                        "p95LatencyMs": 68.0,
                    }
            except (OSError, ValueError, TypeError) as exc:
                logging.getLogger(__name__).debug("Failed to load macro seed fixtures: %s", exc)

        # Overlay live local session events on top of seed baseline so the index reacts immediately!
        with self._lock:
            for dom, live in self._by_domain.items():
                if norm_domain and dom != norm_domain:
                    continue
                target = seed_map.setdefault(
                    dom,
                    {
                        "domain": dom,
                        "displayName": dom,
                        "policyGrade": None,
                        "effectiveGrade": None,
                        "totalEvents": 0,
                        "observedGrade": None,
                        "gradeDistribution": {g: 0 for g in ("A", "B", "C", "D", "E")},
                        "topFlags": [],
                        "p50LatencyMs": 0.0,
                        "p95LatencyMs": 0.0,
                    },
                )
                target["totalEvents"] += live["total"]
                for g, cnt in live["grades"].items():
                    if g in target["gradeDistribution"]:
                        target["gradeDistribution"][g] += cnt
                target["observedGrade"] = compute_observed_grade(target["gradeDistribution"])
                if live["latencies"]:
                    lats = list(live["latencies"])
                    target["p50LatencyMs"] = _percentile(lats, 50)
                    target["p95LatencyMs"] = _percentile(lats, 95)
                target["liveSessionEvents"] = live["total"]

        out: dict[str, Any] = {
            "source": "local-offline-fallback",
            "database": self.database,
            "queryMs": 0.2,
            "querySql": sql,
            "platforms": sorted(seed_map.values(), key=lambda x: x["totalEvents"], reverse=True),
        }
        if error:
            out["fallbackReason"] = error
        return out

    def query_benchmark_leaderboard(self, *, client: httpx.Client | None = None) -> dict[str, Any]:
        """Query ClickHouse `ai_benchmark_traces` (or fallback to `shared/artifacts/benchmark.json`)."""
        sql = BENCHMARK_SUMMARY_SQL
        if self.configured:
            params = {"database": self.database}
            t0 = time.perf_counter()
            try:
                if client is not None:
                    resp = client.post(
                        f"{self.url}/",
                        params=params,
                        auth=(self.user, self.password),
                        content=sql.encode("utf-8"),
                        headers={"Content-Type": "text/plain; charset=utf-8"},
                    )
                else:
                    with httpx.Client(timeout=4.0, follow_redirects=False, trust_env=False) as own_client:
                        resp = own_client.post(
                            f"{self.url}/",
                            params=params,
                            auth=(self.user, self.password),
                            content=sql.encode("utf-8"),
                            headers={"Content-Type": "text/plain; charset=utf-8"},
                        )
                resp.raise_for_status()
                rows = (resp.json() or {}).get("data") or []
                if rows:
                    return {
                        "source": "clickhouse-live",
                        "queryMs": round((time.perf_counter() - t0) * 1000.0, 2),
                        "querySql": sql,
                        "models": rows,
                    }
            except (httpx.HTTPError, OSError, ValueError, TypeError) as exc:
                logging.getLogger(__name__).debug("ClickHouse benchmark query fell back to local artifact: %s", exc)

        if BENCHMARK_ARTIFACT_PATH.is_file():
            artifact = json.loads(BENCHMARK_ARTIFACT_PATH.read_text(encoding="utf-8"))
            return {
                "source": "local-offline-fallback",
                "queryMs": 0.2,
                "querySql": sql,
                "runId": artifact.get("runId"),
                "models": artifact.get("models") or [],
            }
        return {"source": "local-offline-fallback", "queryMs": 0.0, "querySql": sql, "models": []}
