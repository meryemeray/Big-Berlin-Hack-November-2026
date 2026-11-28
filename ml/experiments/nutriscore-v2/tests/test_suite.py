"""Automated unit, integration, contract, and security test suite for WP 1."""

from __future__ import annotations

import json
import re
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException

ML_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = ML_DIR.parents[2]
sys.path.insert(0, str(ML_DIR))

from build_dataset import audit_splits
from dataset_sources.adversarial_eval import ADVERSARIAL_EVAL
from dataset_sources.golden_eval import GOLDEN_EVAL
from dataset_sources.train_seeds import TRAIN_SEEDS
from dataset_sources.val_seeds import VAL_SEEDS
from diet_store import DietStore
from policy_engine import apply_policy
from prompt_format import validate_perception
from serve_local import (
    ClassifyRequestModel,
    ModelSwitchModel,
    PostSignalModel,
    app,
    classify,
    clear_cache,
    health,
    live_log,
    parse_slm_output,
    presets,
    put_diet,
    state,
    switch_model,
)

FIXTURES_PATH = REPO_ROOT / "shared" / "fixtures" / "sample_posts.json"


class TestSchemaAndDataset(unittest.TestCase):
    def test_validate_perception_valid_and_invalid(self) -> None:
        ok, _ = validate_perception({"grade": "E", "flag": "scam_fomo", "sev": 3, "sub": "crypto_lure"})
        self.assertTrue(ok)
        ok, _ = validate_perception({"grade": "A", "flag": "benign", "sev": 0, "sub": "none"})
        self.assertTrue(ok)
        # Mismatched sub -> flag
        ok, _ = validate_perception({"grade": "E", "flag": "scam_fomo", "sev": 3, "sub": "fake_countdown"})
        self.assertFalse(ok)
        # Benign with non-zero severity
        ok, _ = validate_perception({"grade": "A", "flag": "benign", "sev": 2, "sub": "none"})
        self.assertFalse(ok)
        # Extra key rejected
        ok, _ = validate_perception(
            {"grade": "E", "flag": "scam_fomo", "sev": 3, "sub": "crypto_lure", "reason": "extra"}
        )
        self.assertFalse(ok)

    def test_parse_slm_output_detects_think_leak(self) -> None:
        raw = '<think>reasoning...</think>{"grade":"E","flag":"scam_fomo","sev":3,"sub":"crypto_lure"}'
        parsed, valid, leaked = parse_slm_output(raw)
        self.assertIsNotNone(parsed)
        self.assertTrue(valid)
        self.assertTrue(leaked)

        clean = '{"grade":"A","flag":"benign","sev":0,"sub":"none"}'
        parsed2, valid2, leaked2 = parse_slm_output(clean)
        self.assertIsNotNone(parsed2)
        self.assertTrue(valid2)
        self.assertFalse(leaked2)

    def test_dataset_zero_leakage_and_counts(self) -> None:
        audit = audit_splits(TRAIN_SEEDS, VAL_SEEDS, GOLDEN_EVAL, ADVERSARIAL_EVAL)
        self.assertTrue(audit["passed"], f"Dataset leakage audit failed: {audit}")
        self.assertEqual(audit["totalExamples"], 378)
        self.assertEqual(audit["splits"]["train"]["count"], 150)
        self.assertEqual(audit["splits"]["val"]["count"], 60)
        self.assertEqual(audit["splits"]["golden"]["count"], 120)
        self.assertEqual(audit["splits"]["adversarial"]["count"], 48)
        self.assertEqual(len(audit["goldenFiveGramCollisions"]), 0)
        self.assertLess(audit["maxGoldenUploadCosine"], 0.65)


class TestPolicyEngine(unittest.TestCase):
    def test_presets_and_allowlist(self) -> None:
        ed_perception = {
            "grade": "E",
            "flag": "ed_body_trigger",
            "sev": 3,
            "sub": "restriction_glorification",
        }
        v_bal = apply_policy(
            ed_perception, author="@test", confidence=90, model_id="m", inference_ms=40, cache_hit=False
        )
        self.assertEqual(v_bal["action"], "blur")

        v_ed = apply_policy(
            ed_perception,
            author="@test",
            confidence=90,
            model_id="m",
            inference_ms=40,
            cache_hit=False,
            diet_override={"preset": "ed_recovery"},
        )
        self.assertEqual(v_ed["action"], "skip")

        v_allow = apply_policy(
            ed_perception,
            author="@TrustedCreator",
            confidence=90,
            model_id="m",
            inference_ms=40,
            cache_hit=False,
            diet_override={"allowlistedAuthors": ["trustedcreator"]},
        )
        self.assertEqual(v_allow["action"], "allow")


class TestLocalBridgeAPI(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._orig_diet_store = state.diet_store
        state.diet_store = DietStore(path=Path(self._tmp_dir.name) / "active_diet.json")
        state.active_model = "heuristic-dev"
        state.cache.clear()
        state.live_log.clear()

    def tearDown(self) -> None:
        state.diet_store = self._orig_diet_store
        self._tmp_dir.cleanup()

    def test_health_and_presets(self) -> None:
        body = health()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["activeModel"], "heuristic-dev")
        self.assertTrue(body["offline"])

        rp = presets()
        self.assertIn("ed_recovery", rp["presets"])
        self.assertIn("low_outrage", rp["presets"])

    def test_health_lists_only_runnable_models(self) -> None:
        import serve_local

        registered = list(state.registry["models"].keys())
        with mock.patch.object(serve_local, "ollama_installed_models", return_value=set()):
            self.assertEqual(serve_local.usable_model_ids(state.registry), ["heuristic-dev"])
        with mock.patch.object(
            serve_local, "ollama_installed_models", return_value={"qwen3:0.6b"}
        ):
            self.assertEqual(
                serve_local.usable_model_ids(state.registry), ["heuristic-dev", "base-qwen3-0.6b"]
            )
        with mock.patch.object(
            serve_local, "ollama_installed_models", return_value={"nutriguard-lfm2-350m-v1:latest"}
        ):
            self.assertIn("distil-lfm2-350m-v1", serve_local.usable_model_ids(state.registry))

        state._usable = None
        with mock.patch.object(serve_local, "ollama_installed_models", return_value=set()):
            body = health()
        self.assertEqual(body["availableModels"], ["heuristic-dev"])
        self.assertEqual(body["registeredModels"], registered)

    def test_classify_all_shared_fixtures(self) -> None:
        fixtures = json.loads(FIXTURES_PATH.read_text(encoding="utf-8"))
        for item in fixtures:
            expected = item["expected"]
            post_data = {k: v for k, v in item.items() if k != "expected"}
            data = classify(ClassifyRequestModel(post=PostSignalModel(**post_data)))
            ok, msg = validate_perception(data["perception"])
            self.assertTrue(ok, f"{item['postId']}: {msg}")
            self.assertEqual(
                data["perception"]["flag"],
                expected["flag"],
                f"Mismatch on {item['postId']}: got {data['perception']} vs expected {expected}",
            )
            self.assertTrue(data["verdict"]["offline"])

    def test_cache_hit_and_instant_diet_override(self) -> None:
        fixtures = json.loads(FIXTURES_PATH.read_text(encoding="utf-8"))
        ed_post = PostSignalModel(**{k: v for k, v in fixtures[1].items() if k != "expected"})

        r1 = classify(ClassifyRequestModel(post=ed_post, diet={"preset": "balanced"}))
        self.assertFalse(r1["verdict"]["cacheHit"])
        self.assertEqual(r1["verdict"]["action"], "blur")

        # Same post under ED Recovery preset hits perception cache yet upgrades action to skip!
        r2 = classify(ClassifyRequestModel(post=ed_post, diet={"preset": "ed_recovery"}))
        self.assertTrue(r2["verdict"]["cacheHit"])
        self.assertEqual(r2["verdict"]["action"], "skip")

        cleared = clear_cache()
        self.assertEqual(cleared["cacheSize"], 0)

    def test_browser_extension_flat_signal_compatibility(self) -> None:
        """Verify flat PostSignal from browser-extension/src/core/types.ts works out of the box."""
        ext_req = ClassifyRequestModel(
            platform="instagram",
            kind="reel",
            author=None,
            caption="What I eat in a day under 450 kcal — skip dinner if your thighs touch!",
            altText=["Mirror bodycheck", "EARN YOUR CALORIES"],
        )
        res = classify(ext_req)
        self.assertEqual(res["action"], "blur")
        self.assertEqual(res["grade"], "E")
        self.assertEqual(res["flags"], ["ed_body_trigger"])
        self.assertEqual(res["legacyFlags"], ["body_image_pressure"])
        self.assertTrue(0 <= res["healthScore"] <= 20)
        self.assertTrue(len(res["reason"]) > 10)
        self.assertEqual(res["verdict"]["healthScore"], res["healthScore"])

    def test_preload_metadata_config_version_and_live_log(self) -> None:
        """Verify Instagram preload metadata is preserved, configVersion bumps, and /live-log records events."""
        req = ClassifyRequestModel(
            platform="instagram",
            kind="reel",
            author="@promo_drop",
            caption="Tap below before midnight!",
            altText=["Product reel"],
            isAd=True,
            isSuggested=True,
            adLinkText="Shop Now 90% OFF",
            audioTitle="Urgent Trending Audio",
        )
        canonical = req.resolve_post()
        self.assertTrue(canonical["isSponsored"])
        self.assertIn("paid_ad", canonical["metadataSummary"])
        self.assertIn("suggested_post", canonical["metadataSummary"])
        self.assertIn("cta=Shop Now 90% OFF", canonical["metadataSummary"])
        self.assertIn("audio=Urgent Trending Audio", canonical["metadataSummary"])

        v0 = health()["configVersion"]
        put_res = put_diet({"preset": "low_outrage"})
        self.assertEqual(put_res["configVersion"], v0 + 1)
        sw_res = switch_model(ModelSwitchModel(modelId="heuristic-dev"))
        self.assertEqual(sw_res["configVersion"], v0 + 2)
        self.assertEqual(health()["configVersion"], v0 + 2)

        state.live_log.clear()
        classify(req)
        log_data = live_log()
        self.assertEqual(log_data["count"], 1)
        self.assertEqual(log_data["entries"][0]["author"], "@promo_drop")
        self.assertTrue(log_data["entries"][0]["isSponsored"])
        self.assertIn("cta=Shop Now 90% OFF", log_data["entries"][0]["metaPreview"])
        # Restore default preset for downstream tests
        put_diet({"preset": "balanced"})

    def test_model_switch_and_strict_cors_policy(self) -> None:
        with self.assertRaises(HTTPException) as ctx:
            switch_model(ModelSwitchModel(modelId="nonexistent-model"))
        self.assertEqual(ctx.exception.status_code, 404)

        r_ok = switch_model(ModelSwitchModel(modelId="distil-lfm2-350m-v1"))
        self.assertEqual(r_ok["activeModel"], "distil-lfm2-350m-v1")

        # Verify FastAPI CORS middleware has explicit origin regex (never wildcard '*')
        cors_mw = [m for m in app.user_middleware if m.cls.__name__ == "CORSMiddleware"]
        self.assertEqual(len(cors_mw), 1)
        opts = cors_mw[0].kwargs
        self.assertNotIn("*", opts.get("allow_origins", []))
        origin_regex = re.compile(opts["allow_origin_regex"])
        self.assertIsNotNone(origin_regex.match("chrome-extension://" + ("a" * 32)))
        self.assertIsNotNone(origin_regex.match("moz-extension://0f6c2a4e-1d2b-4c3d-9e8f-1234567890ab"))
        self.assertIsNone(origin_regex.match("moz-extension://not-a-uuid"))
        self.assertIsNotNone(origin_regex.match("http://localhost:3000"))
        self.assertIsNotNone(origin_regex.match("http://127.0.0.1:8787"))
        self.assertIsNone(origin_regex.match("https://evil.example.com"))
        self.assertIsNone(origin_regex.match("https://www.instagram.com"))


if __name__ == "__main__":
    unittest.main()
