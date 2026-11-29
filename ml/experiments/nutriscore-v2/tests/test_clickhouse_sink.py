"""Unit tests for ClickHouse privacy-preserving telemetry sink, OLAP queries, and bridge fast-paths."""

from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import httpx

ML_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = ML_DIR.parents[2]
sys.path.insert(0, str(ML_DIR))
sys.path.insert(0, str(REPO_ROOT / "clickhouse"))

# Isolate unit tests from the developer's real ~/.nutriguard/ filters and desktop lock file.
_TEST_TMP = tempfile.TemporaryDirectory()
os.environ.setdefault("NUTRIGUARD_DIET_PATH", str(Path(_TEST_TMP.name) / "active_diet.json"))
os.environ.setdefault(
    "NUTRIGUARD_DESKTOP_LOCK_PATH", str(Path(_TEST_TMP.name) / "desktop-lock.json")
)

import bootstrap_clickhouse  # noqa: E402
import serve_local  # noqa: E402
from clickhouse_sink import (  # noqa: E402
    ClickHouseAnalyticsManager,
    is_safe_clickhouse_url,
    sanitize_anonymous_event,
    sends_plaintext_credentials,
)
from diet_store import DietStore  # noqa: E402


class TestClickHousePrivacyAndSink(unittest.TestCase):
    def test_sanitize_rejects_any_pii_or_extra_fields(self) -> None:
        valid = {
            "domain": "instagram",
            "grade": "E",
            "flag": "scam_fomo",
            "action": "skip",
            "latency_ms": 48.5,
            "model_version": "distil-lfm2-350m-v2",
            "event_count": 1,
        }
        ev, reason = sanitize_anonymous_event(valid)
        self.assertIsNotNone(ev, reason)
        assert ev is not None
        self.assertEqual(ev["domain"], "instagram.com")

        for forbidden_key in ("text", "caption", "author", "userId", "url", "altText"):
            bad = {**valid, forbidden_key: "leaked"}
            ev2, err = sanitize_anonymous_event(bad)
            self.assertIsNone(ev2)
            self.assertIn("Privacy violation", err)

    def test_clickhouse_url_ssrf_guard(self) -> None:
        self.assertTrue(is_safe_clickhouse_url("https://abc123.eu-central-1.aws.clickhouse.cloud:8443"))
        self.assertTrue(is_safe_clickhouse_url("http://127.0.0.1:8123"))
        self.assertTrue(is_safe_clickhouse_url("http://localhost:8123"))
        self.assertFalse(is_safe_clickhouse_url("http://evil.example.com:8123"))
        self.assertFalse(is_safe_clickhouse_url("http://169.254.169.254/latest/meta-data"))

    def test_password_never_sent_over_plaintext_http(self) -> None:
        self.assertTrue(sends_plaintext_credentials("http://127.0.0.1:8123", "secret"))
        self.assertFalse(sends_plaintext_credentials("http://127.0.0.1:8123", ""))
        self.assertFalse(sends_plaintext_credentials("https://ch.example:8443", "secret"))
        with self.assertLogs("clickhouse_sink", level="WARNING"):
            sink = ClickHouseAnalyticsManager(url="http://127.0.0.1:8123", password="secret", opt_in=True)
        self.assertEqual(sink.url, "")
        self.assertEqual(
            ClickHouseAnalyticsManager(url="http://127.0.0.1:8123", password="", opt_in=True).url,
            "http://127.0.0.1:8123",
        )
        self.assertFalse(is_safe_clickhouse_url("https://user:pass@clickhouse.cloud:8443"))

    def test_opt_in_flush_sends_strict_7_field_json_and_parameterized_rollup_query(self) -> None:
        captured_requests: list[tuple[str, dict[str, str], str]] = []

        def handler(request: httpx.Request) -> httpx.Response:
            captured_requests.append(
                (str(request.url.path), dict(request.url.params), request.content.decode("utf-8"))
            )
            if "INSERT INTO" in request.url.params.get("query", ""):
                return httpx.Response(200, text="")
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "domain": "instagram.com",
                            "grade": "E",
                            "flag": "scam_fomo",
                            "events": 120,
                            "lat_q": [42.0, 79.0],
                        },
                        {
                            "domain": "instagram.com",
                            "grade": "A",
                            "flag": "benign",
                            "events": 180,
                            "lat_q": [38.0, 64.0],
                        },
                    ]
                },
            )

        transport = httpx.MockTransport(handler)
        client = httpx.Client(transport=transport)

        mgr = ClickHouseAnalyticsManager(
            url="https://demo.eu-central-1.aws.clickhouse.cloud:8443",
            user="default",
            password="test-password",
            database="nutrilabel",
            opt_in=True,
        )
        mgr.record_classification(
            platform="instagram",
            grade="E",
            flag="scam_fomo",
            action="skip",
            latency_ms=41.2,
            model_version="distil-lfm2-350m-v2",
        )
        flush_res = mgr.flush(client=client)
        self.assertEqual(flush_res["status"], "ok")
        self.assertEqual(flush_res["flushed"], 1)
        self.assertEqual(flush_res["queued"], 0)

        # Verify INSERT payload has strictly the 7 anonymous keys (0 PII)
        _, insert_params, insert_body = captured_requests[0]
        self.assertEqual(insert_params["async_insert"], "1")
        row = json.loads(insert_body.strip())
        self.assertEqual(
            set(row.keys()),
            {"domain", "grade", "flag", "action", "latency_ms", "model_version", "event_count"},
        )

        # Verify parameterized AggregatingMergeTree query uses param_domain binding (0 SQL interpolation)
        idx = mgr.query_platform_index(domain="instagram.com", client=client)
        self.assertEqual(idx["source"], "clickhouse-live")
        self.assertEqual(len(idx["platforms"]), 1)
        self.assertEqual(idx["platforms"][0]["domain"], "instagram.com")
        self.assertEqual(idx["platforms"][0]["totalEvents"], 300)
        self.assertEqual(idx["platforms"][0]["topFlags"][0]["flag"], "scam_fomo")
        _, q_params, q_body = captured_requests[1]
        self.assertEqual(q_params["param_domain"], "instagram.com")
        self.assertIn("{domain:String}", q_body)
        self.assertIn("sumMerge(total_events)", q_body)

    def test_offline_fallback_overlays_live_session_and_bootstrap_dry_run_validates(self) -> None:
        mgr = ClickHouseAnalyticsManager(url="", opt_in=False)
        mgr.record_classification(
            platform="instagram",
            grade="E",
            flag="ed_body_trigger",
            action="blur",
            latency_ms=52.0,
            model_version="distil-lfm2-350m-v2",
            fast_path=False,
        )
        res = mgr.query_platform_index(domain="instagram.com")
        self.assertEqual(res["source"], "local-offline-fallback")
        self.assertEqual(res["platforms"][0]["domain"], "instagram.com")
        self.assertGreaterEqual(res["platforms"][0]["liveSessionEvents"], 1)

        stmts = bootstrap_clickhouse.split_sql_statements(
            bootstrap_clickhouse.SCHEMA_PATH.read_text(encoding="utf-8"), "nutrilabel"
        )
        self.assertGreaterEqual(len(stmts), 6)
        self.assertGreater(len(bootstrap_clickhouse.build_platform_snapshot_rows()), 0)
        self.assertGreater(len(bootstrap_clickhouse.build_benchmark_trace_rows()), 0)


class TestBridgeFastPathCachePoisoningAndAutoSelect(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._orig_diet_store = serve_local.state.diet_store
        self._orig_analytics = serve_local.state.analytics
        serve_local.state.diet_store = DietStore(path=Path(self._tmp_dir.name) / "active_diet.json")
        serve_local.state.analytics = ClickHouseAnalyticsManager(url="", opt_in=False)
        serve_local.state.active_model = "distil-lfm2-350m-v2"
        serve_local.state.cache.clear()
        serve_local.state.live_log.clear()

    def tearDown(self) -> None:
        serve_local.state.diet_store = self._orig_diet_store
        serve_local.state.analytics = self._orig_analytics
        serve_local.state.active_model = "heuristic-dev"
        serve_local.state.cache.clear()
        self._tmp_dir.cleanup()

    def test_followed_organic_fastpath_skips_ollama_when_on_and_scans_when_off(self) -> None:
        scam_text = "Guaranteed 10x crypto sniper returns, DM me PROFIT!"
        with mock.patch.object(
            serve_local,
            "infer_via_ollama",
            return_value=({"grade": "E", "flag": "scam_fomo", "sev": 3, "sub": "crypto_lure"}, 95, True, False, "{}"),
        ) as mock_ollama:
            # Default: alwaysShowFollowing=True -> skips Ollama completely (<1ms)
            serve_local.put_diet({"preset": "balanced", "alwaysShowFollowing": True, "customTopics": []})
            out_fast = serve_local.classify(
                serve_local.ClassifyRequestModel(platform="instagram", caption=scam_text, isFollowing=True)
            )
            self.assertEqual(out_fast["action"], "allow")
            self.assertTrue(out_fast["followed"])
            self.assertEqual(mock_ollama.call_count, 0)
            self.assertEqual(serve_local.analytics_stats()["session"]["fastPathSkipped"], 1)

            # Turning alwaysShowFollowing OFF scans followed accounts through the SLM!
            serve_local.put_diet({"preset": "balanced", "alwaysShowFollowing": False, "customTopics": []})
            out_scanned = serve_local.classify(
                serve_local.ClassifyRequestModel(platform="instagram", caption=scam_text, isFollowing=True)
            )
            self.assertEqual(out_scanned["action"], "skip")
            self.assertEqual(mock_ollama.call_count, 1)

    def test_ollama_transient_fallback_never_poisons_slm_cache(self) -> None:
        text = "Normal morning coffee post in Berlin"
        with mock.patch.object(
            serve_local,
            "infer_via_ollama",
            side_effect=[
                RuntimeError("Ollama restarting"),
                ({"grade": "D", "flag": "emotional_doom_manip", "sev": 2, "sub": "doom_spiral_bait"}, 91, True, False, "{}"),
            ],
        ) as mock_ollama:
            r1 = serve_local.classify(serve_local.ClassifyRequestModel(platform="instagram", caption=text))
            self.assertTrue(r1["verdict"]["modelId"].endswith(":fallback"))
            self.assertEqual(len(serve_local.state.cache), 0)

            # Next call must NOT hit poisoned cache; it calls real Ollama and caches the real result!
            r2 = serve_local.classify(serve_local.ClassifyRequestModel(platform="instagram", caption=text))
            self.assertEqual(r2["verdict"]["modelId"], "distil-lfm2-350m-v2")
            self.assertEqual(r2["perception"]["flag"], "emotional_doom_manip")
            self.assertFalse(r2["verdict"]["cacheHit"])
            self.assertEqual(mock_ollama.call_count, 2)
            self.assertEqual(len(serve_local.state.cache), 1)

    def test_pick_best_installed_model_prefers_newest_distil_model(self) -> None:
        reg = serve_local.state.registry
        self.assertEqual(
            serve_local.pick_best_installed_model(reg, ["heuristic-dev", "base-lfm2-350m"]),
            "heuristic-dev",
        )
        self.assertEqual(
            serve_local.pick_best_installed_model(
                reg, ["heuristic-dev", "distil-lfm2-350m-v1", "distil-lfm2-350m-v2"]
            ),
            "distil-lfm2-350m-v2",
        )
        self.assertEqual(
            serve_local.pick_best_installed_model(
                reg, ["heuristic-dev", "distil-lfm2-350m-v2", "distil-lfm2-350m-v3"]
            ),
            "distil-lfm2-350m-v3",
        )


if __name__ == "__main__":
    unittest.main()
