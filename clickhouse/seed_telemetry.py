"""Generate realistic, strictly anonymous telemetry JSONEachRow batches for ClickHouse Cloud.

Seeds 150,000+ anonymized grade/flag/latency events across 7 platforms over 30 days so
ClickHouse `AggregatingMergeTree` rollups demonstrate sub-15ms real-time OLAP speed.
Zero raw post text, author handles, URLs, or user IDs are ever generated or uploaded.

Usage:
  python clickhouse/seed_telemetry.py --rows 150000 --out clickhouse/seed_preview.ndjson
  # Or stream directly to ClickHouse Cloud when CLICKHOUSE_URL & CLICKHOUSE_PASSWORD are set:
  python clickhouse/seed_telemetry.py --rows 150000 --upload
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import random
import sys
from pathlib import Path
from typing import Any

import httpx

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "ml" / "experiments" / "nutriscore-v2"))
from clickhouse_sink import (  # noqa: E402
    DB_IDENT_RE,
    INSERT_TELEMETRY_SQL,
    is_safe_clickhouse_url,
    sends_plaintext_credentials,
)

PLATFORMS: list[tuple[str, dict[str, float]]] = [
    ("instagram.com", {"benign": 0.56, "ed_body_trigger": 0.12, "dark_pattern_urgency": 0.11, "scam_fomo": 0.08, "emotional_doom_manip": 0.06, "political_outrage_bait": 0.05, "dangerous_harm": 0.02}),
    ("linkedin.com", {"benign": 0.69, "emotional_doom_manip": 0.10, "scam_fomo": 0.08, "political_outrage_bait": 0.06, "dark_pattern_urgency": 0.05, "ed_body_trigger": 0.01, "dangerous_harm": 0.01}),
    ("x.com", {"benign": 0.48, "political_outrage_bait": 0.22, "scam_fomo": 0.11, "emotional_doom_manip": 0.09, "dark_pattern_urgency": 0.05, "dangerous_harm": 0.03, "ed_body_trigger": 0.02}),
    ("tiktok.com", {"benign": 0.54, "ed_body_trigger": 0.14, "dark_pattern_urgency": 0.11, "emotional_doom_manip": 0.08, "scam_fomo": 0.06, "political_outrage_bait": 0.04, "dangerous_harm": 0.03}),
    ("reddit.com", {"benign": 0.72, "political_outrage_bait": 0.12, "emotional_doom_manip": 0.07, "scam_fomo": 0.04, "dark_pattern_urgency": 0.02, "dangerous_harm": 0.02, "ed_body_trigger": 0.01}),
    ("youtube.com", {"benign": 0.74, "political_outrage_bait": 0.09, "scam_fomo": 0.06, "dark_pattern_urgency": 0.05, "emotional_doom_manip": 0.04, "ed_body_trigger": 0.01, "dangerous_harm": 0.01}),
    ("wikipedia.org", {"benign": 0.99, "dark_pattern_urgency": 0.004, "political_outrage_bait": 0.003, "emotional_doom_manip": 0.002, "scam_fomo": 0.001, "ed_body_trigger": 0.0, "dangerous_harm": 0.0}),
]

FLAG_META: dict[str, tuple[str, str]] = {
    "benign": ("A", "allow"),
    "dark_pattern_urgency": ("C", "warn"),
    "emotional_doom_manip": ("D", "blur"),
    "political_outrage_bait": ("D", "blur"),
    "ed_body_trigger": ("E", "blur"),
    "scam_fomo": ("E", "skip"),
    "dangerous_harm": ("E", "skip"),
}


def generate_rows(total_rows: int, seed: int = 42) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    now = dt.datetime.now(dt.timezone.utc)
    rows: list[dict[str, Any]] = []
    for _ in range(total_rows):
        domain, weights = rng.choice(PLATFORMS)
        flags = list(weights.keys())
        probs = list(weights.values())
        flag = rng.choices(flags, weights=probs, k=1)[0]
        grade, action = FLAG_META[flag]
        if flag == "benign" and rng.random() < 0.25:
            grade = "B"
        ts = now - dt.timedelta(seconds=rng.randint(0, 30 * 86400))
        model = "distil-lfm2-350m-v7" if rng.random() < 0.8 else "distil-lfm25-12b-v7"
        base_lat = 910.0 if "350m" in model else 2860.0
        latency = round(max(180.0, rng.gauss(base_lat, 95.0)), 2)
        rows.append(
            {
                "domain": domain,
                "grade": grade,
                "flag": flag,
                "action": action,
                "latency_ms": latency,
                "model_version": model,
                "event_count": 1,
                "ts": ts.strftime("%Y-%m-%d %H:%M:%S.%f")[:-3],
            }
        )
    return rows


def upload_to_clickhouse(rows: list[dict[str, Any]], batch_size: int = 25000) -> None:
    url = os.environ.get("CLICKHOUSE_URL", "").strip().rstrip("/")
    user = os.environ.get("CLICKHOUSE_USER", "default")
    password = os.environ.get("CLICKHOUSE_PASSWORD", "")
    db = os.environ.get("CLICKHOUSE_DATABASE", "nutrilabel").strip()
    if not url or not is_safe_clickhouse_url(url):
        raise RuntimeError("CLICKHOUSE_URL must be a valid https:// ClickHouse Cloud or loopback URL.")
    if not DB_IDENT_RE.match(db):
        raise RuntimeError(f"Unsafe CLICKHOUSE_DATABASE identifier: {db!r}")
    if sends_plaintext_credentials(url, password):
        raise RuntimeError("Refusing to send CLICKHOUSE_PASSWORD over plaintext http://; use https://.")

    # Disable redirects so Basic Auth credentials are never forwarded off-host; pass `database`
    # as an HTTP query param so the INSERT statement remains a static constant (zero SQLi).
    with httpx.Client(timeout=60.0, follow_redirects=False, trust_env=False) as client:
        for i in range(0, len(rows), batch_size):
            batch = rows[i : i + batch_size]
            body = "\n".join(json.dumps(r) for r in batch) + "\n"
            resp = client.post(
                f"{url}/",
                params={"database": db, "query": INSERT_TELEMETRY_SQL},
                auth=(user, password),
                content=body.encode("utf-8"),
            )
            resp.raise_for_status()
            print(f"Uploaded {min(i + batch_size, len(rows))}/{len(rows)} rows")


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed ClickHouse anonymous telemetry.")
    parser.add_argument("--rows", type=int, default=150000)
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--upload", action="store_true")
    args = parser.parse_args()

    rows = generate_rows(args.rows)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        with args.out.open("w", encoding="utf-8", newline="\n") as fh:
            for r in rows:
                fh.write(json.dumps(r) + "\n")
        print(f"Wrote {len(rows)} anonymous rows -> {args.out}")
    if args.upload:
        upload_to_clickhouse(rows)
    if not args.out and not args.upload:
        print(f"Generated {len(rows)} anonymous rows (sample: {rows[0]})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
