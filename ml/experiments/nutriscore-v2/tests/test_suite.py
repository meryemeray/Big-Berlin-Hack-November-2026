"""Automated unit, integration, contract, and security test suite for WP 1."""

from __future__ import annotations

import json
import os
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

# Never read the user's real saved filters (~/.nutriguard/active_diet.json) at import time.
_DIET_DIR = tempfile.TemporaryDirectory()
os.environ["NUTRIGUARD_DIET_PATH"] = str(Path(_DIET_DIR.name) / "active_diet.json")
# Nor the desktop app's strict mode (~/.nutriguard/desktop-lock.json).
os.environ["NUTRIGUARD_DESKTOP_LOCK_PATH"] = str(Path(_DIET_DIR.name) / "desktop-lock.json")

from build_dataset import audit_splits
from dataset_sources.adversarial_eval import ADVERSARIAL_EVAL
from dataset_sources.golden_eval import GOLDEN_EVAL
from dataset_sources.train_seeds import TRAIN_SEEDS
from dataset_sources.val_seeds import VAL_SEEDS
from diet_store import DietStore
from heuristics import heuristic_dev_classifier
from policy_engine import apply_policy, find_topic, resolve_diet, sanitize_topics
from prompt_format import SUB_TO_FLAG, VALID_FLAGS, load_strict_grammar_schema, validate_perception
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

    def test_strict_grammar_schema_couples_flag_and_sub(self) -> None:
        schema = load_strict_grammar_schema()
        branches = schema.get("oneOf", [])
        self.assertEqual(len(branches), len(VALID_FLAGS))
        seen_subs: set[str] = set()
        for br in branches:
            fl = br["properties"]["flag"]["enum"][0]
            subs = br["properties"]["sub"]["enum"]
            for s in subs:
                self.assertEqual(SUB_TO_FLAG[s], fl)
                seen_subs.add(s)
            if fl == "benign":
                self.assertEqual(br["properties"]["grade"]["enum"], ["A", "B"])
                self.assertEqual(br["properties"]["sev"]["enum"], [0])
            else:
                self.assertEqual(br["properties"]["grade"]["enum"], ["C", "D", "E"])
                self.assertEqual(br["properties"]["sev"]["enum"], [1, 2, 3])
        self.assertEqual(seen_subs, set(SUB_TO_FLAG.keys()))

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


BENIGN = {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}
SCAM = {"grade": "E", "flag": "scam_fomo", "sev": 3, "sub": "crypto_lure"}


def verdict_for(perception, post, diet=None):
    return apply_policy(
        perception, author=post.get("author", "@x"), confidence=90, model_id="m",
        inference_ms=1, cache_hit=False, diet_override=diet, post=post,
    )


class TestCustomTopics(unittest.TestCase):
    CATS = {"customTopics": [{"term": "cat", "action": "blur"}]}

    def test_matches_words_plurals_hashtags_and_image_descriptions(self) -> None:
        topics = resolve_diet(self.CATS)["customTopics"]
        for post in [
            {"text": "Look at my cat!"},
            {"text": "Two Cats sleeping"},
            {"text": "the cat's bed"},
            {"text": "sunday vibes #CatsOfInstagram"},
            {"text": "#cats"},
            {"text": "", "altText": "May be an image of cat and indoor"},
            {"text": "", "altText": ["Photo by x", "May be an image of cat"]},
            {"text": "New drop\n\nSpoken in the video: my cat ate the plant"},
        ]:
            self.assertIsNotNone(find_topic(topics, post), post)

    def test_does_not_match_inside_other_words(self) -> None:
        topics = resolve_diet(self.CATS)["customTopics"]
        for text in ["Pick a category", "education matters", "#education", "concatenate", "scatter"]:
            self.assertIsNone(find_topic(topics, {"text": text}), text)

    def test_short_topics_do_not_match_unrelated_hashtags(self) -> None:
        ai = sanitize_topics(["ai"])
        for text in ["#airbnb", "#aid", "#AIRBNB", "#aisle", "said again", "#maintenance"]:
            self.assertIsNone(find_topic(ai, {"text": text}), text)
        for text in ["#ai", "#AI", "#AIArt", "#AI_art", "#ai2026", "AI is everywhere", "new #ais"]:
            self.assertIsNotNone(find_topic(ai, {"text": text}), text)
        cat = sanitize_topics(["cat"])
        for text in ["#category", "#catholic", "#cattle"]:
            self.assertIsNone(find_topic(cat, {"text": text}), text)

    def test_longer_topics_match_as_hashtag_prefix(self) -> None:
        crypto = sanitize_topics(["crypto"])
        self.assertIsNotNone(find_topic(crypto, {"text": "#cryptocurrency to the moon"}))

    def test_phrases_match_with_spaces_hyphens_or_as_one_hashtag(self) -> None:
        topics = sanitize_topics(["Climate Change"])
        for text in ["climate change is real", "Climate-change protest", "#ClimateChange"]:
            self.assertIsNotNone(find_topic(topics, {"text": text}), text)

    def test_topic_blurs_an_otherwise_fine_post_and_says_why(self) -> None:
        v = verdict_for(BENIGN, {"text": "my cat", "isFollowing": True}, self.CATS)
        self.assertEqual(v["action"], "blur")  # topics apply to followed accounts too
        self.assertEqual(v["topic"], "cat")
        self.assertIn("cat", v["reason"])
        self.assertEqual(v["title"], "Your topic")

    def test_topic_only_makes_a_verdict_stricter(self) -> None:
        v = verdict_for(SCAM, {"text": "cat crypto bot"}, {**self.CATS, "rules": {"scam_fomo": "skip"}})
        self.assertEqual(v["action"], "skip")
        self.assertIsNone(v["topic"])  # the model's verdict decided, not the topic
        v = verdict_for(BENIGN, {"text": "cat"}, {"customTopics": [{"term": "cat", "action": "skip"}]})
        self.assertEqual(v["action"], "skip")

    def test_sanitizes_user_input(self) -> None:
        topics = sanitize_topics(
            ["  #Cat ", "cat", "<script>", "", 42, {"term": "dogs", "action": "nuke"}, "x" * 41]
        )
        self.assertEqual(topics, [{"term": "cat", "action": "blur"}, {"term": "dogs", "action": "blur"}])
        self.assertEqual(len(sanitize_topics([f"topic {i}" for i in range(50)])), 30)


def graded(grade, flag="benign", sev=0):
    return {"grade": grade, "flag": flag, "sev": sev, "sub": "none"}


class TestNutriScoreLimit(unittest.TestCase):
    def test_up_to_c_shows_a_to_c_and_blurs_d_and_e(self) -> None:
        limit = {"maxGrade": "C"}
        for grade in ("A", "B", "C"):
            self.assertEqual(verdict_for(graded(grade), {"text": "x"}, limit)["action"], "allow", grade)
        for grade in ("D", "E"):
            v = verdict_for(graded(grade), {"text": "x"}, limit)
            self.assertEqual(v["action"], "blur", grade)
            self.assertEqual(v["reason"], f"Nutri-Score {grade}: you only show posts graded A–C.")

    def test_e_or_no_limit_shows_everything(self) -> None:
        for limit in ({"maxGrade": "E"}, {}, {"maxGrade": "nonsense"}):
            self.assertEqual(verdict_for(graded("E"), {"text": "x"}, limit)["action"], "allow", limit)

    def test_limit_only_makes_verdicts_stricter(self) -> None:
        # A category rule that removes the post wins over the limit's blur.
        v = verdict_for(graded("E", "scam_fomo", 3), {"text": "x"}, {"maxGrade": "C", "rules": {"scam_fomo": "skip"}})
        self.assertEqual(v["action"], "skip")

    def test_people_you_follow_skip_the_limit_but_not_your_topics(self) -> None:
        followed = {"text": "my cat", "isFollowing": True}
        self.assertEqual(verdict_for(graded("E"), followed, {"maxGrade": "B"})["action"], "allow")
        topics = {"maxGrade": "B", "customTopics": ["cat"]}
        self.assertEqual(verdict_for(graded("E"), followed, topics)["action"], "blur")


class TestFollowingRule(unittest.TestCase):
    def test_posts_from_people_you_follow_are_shown(self) -> None:
        self.assertEqual(verdict_for(SCAM, {"text": "x", "isFollowing": True})["action"], "allow")
        self.assertTrue(verdict_for(SCAM, {"text": "x", "isFollowing": True})["followed"])
        self.assertNotEqual(verdict_for(SCAM, {"text": "x", "isFollowing": False})["action"], "allow")

    def test_ads_and_suggested_posts_are_always_checked(self) -> None:
        for extra in ({"isSponsored": True}, {"isSuggested": True}):
            v = verdict_for(SCAM, {"text": "x", "isFollowing": True, **extra})
            self.assertNotEqual(v["action"], "allow", extra)

    def test_switch_off_checks_everyone(self) -> None:
        v = verdict_for(SCAM, {"text": "x", "isFollowing": True}, {"alwaysShowFollowing": False})
        self.assertNotEqual(v["action"], "allow")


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

    def test_stored_topics_reach_requests_without_a_diet(self) -> None:
        put_diet({"preset": "balanced", "customTopics": ["#Cat"]})
        self.assertEqual(
            state.diet_store.get()["customTopics"], [{"term": "cat", "action": "blur"}]
        )
        # The extension sends no diet and gets the stored topics...
        out = classify(ClassifyRequestModel(platform="instagram", caption="My cat is asleep"))
        self.assertEqual((out["action"], out["topic"]), ("blur", "cat"))
        # ...the desktop app's "Try your filters" sends its own diet, which wins.
        out = classify(ClassifyRequestModel(post=PostSignalModel(text="My cat"), diet={"customTopics": []}))
        self.assertEqual(out["action"], "allow")

    def test_follow_switch_and_topics_survive_a_restart(self) -> None:
        path = Path(self._tmp_dir.name) / "restart.json"
        DietStore(path=path).update({"alwaysShowFollowing": False, "customTopics": [{"term": "cat", "action": "skip"}]})
        again = DietStore(path=path).get()
        self.assertFalse(again["alwaysShowFollowing"])
        self.assertEqual(again["customTopics"], [{"term": "cat", "action": "skip"}])

    def test_invalid_follow_switch_or_topics_are_refused(self) -> None:
        for payload in (
            {"alwaysShowFollowing": "yes"},
            {"customTopics": "cat"},
            {"customTopics": ["<script>"]},
            {"customTopics": [{"term": "cat", "action": "nuke"}]},
            {"customTopics": [f"topic {i}" for i in range(31)]},
        ):
            with self.assertRaises(HTTPException, msg=payload) as ctx:
                put_diet(payload)
            self.assertEqual(ctx.exception.status_code, 422)

    def test_keyword_fallback_is_not_cached_as_the_models_answer(self) -> None:
        import serve_local

        req = ClassifyRequestModel(
            platform="instagram", caption="Guaranteed 10x returns, DM me", modelOverride="distil-lfm2-350m-v2"
        )
        with mock.patch.object(serve_local, "infer_via_ollama", side_effect=ConnectionError("loading")):
            first = classify(req)
        self.assertTrue(first["verdict"]["modelId"].endswith(":fallback"))
        self.assertEqual(len(state.cache), 0)

        model_answer = ({"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}, 90, None, None, None)
        with mock.patch.object(serve_local, "infer_via_ollama", return_value=model_answer):
            second = classify(req)  # the model is back: asked again, not served from cache
        self.assertEqual((second["verdict"]["modelId"], second["action"]), ("distil-lfm2-350m-v2", "allow"))
        self.assertEqual(len(state.cache), 1)

    def test_nutriscore_limit_is_saved_and_validated(self) -> None:
        put_diet({"maxGrade": "c"})
        self.assertEqual(state.diet_store.get()["maxGrade"], "C")
        with self.assertRaises(HTTPException) as ctx:
            put_diet({"maxGrade": "F"})
        self.assertEqual(ctx.exception.status_code, 422)

    def test_following_flag_from_the_extension_is_honored(self) -> None:
        put_diet({"preset": "balanced"})
        scam = "Guaranteed 10x returns, DM me for the crypto bot"
        followed = classify(ClassifyRequestModel(platform="instagram", caption=scam, isFollowing=True))
        stranger = classify(ClassifyRequestModel(platform="instagram", caption=scam, isFollowing=False))
        ad = classify(ClassifyRequestModel(platform="instagram", caption=scam, isFollowing=True, isAd=True))
        self.assertEqual((followed["action"], followed["followed"]), ("allow", True))
        self.assertNotEqual(stranger["action"], "allow")
        self.assertNotEqual(ad["action"], "allow")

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

    def test_sparse_empty_post_fast_path(self) -> None:
        """Zero-context posts short-circuit conservatively, while short topics, [OCR], and spoken audio still run."""
        import serve_local

        switch_model(ModelSwitchModel(modelId="distil-lfm2-350m-v2"))
        state.live_log.clear()
        sparse_req = ClassifyRequestModel(
            platform="instagram",
            kind="reel",
            author="@quiet_clip",
            caption="💀",
            altText=["May be an image of text"],
        )
        with mock.patch.object(serve_local, "infer_via_ollama") as mock_ollama:
            res = classify(sparse_req)
            mock_ollama.assert_not_called()
        self.assertEqual(res["action"], "allow")
        self.assertEqual(res["grade"], "A")
        self.assertEqual(res["flags"], [])
        self.assertTrue(live_log()["entries"][-1]["fastPath"])

        # Short alphanumeric captions (e.g. "cat" or 3+ letters) MUST NOT bypass SLM or custom topics.
        short_word_req = ClassifyRequestModel(
            platform="instagram",
            kind="post",
            author="@pet_fan",
            caption="cat",
            diet={"customTopics": [{"term": "cat", "action": "blur"}]},
        )
        with mock.patch.object(
            serve_local,
            "infer_via_ollama",
            return_value=(
                {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"},
                95,
                True,
                False,
                '{"grade":"A","flag":"benign","sev":0,"sub":"none"}',
            ),
        ) as mock_ollama:
            res_short = classify(short_word_req)
            mock_ollama.assert_called_once()
        self.assertEqual((res_short["action"], res_short["topic"]), ("blur", "cat"))

        # When [OCR]: text is present even with empty caption, the SLM MUST still run.
        ocr_req = ClassifyRequestModel(
            platform="instagram",
            kind="post",
            author="@ocr_scam",
            caption="",
            altText=["May be an image of text | [OCR]: GUARANTEED 10X CRYPTO BOT DM VIP"],
        )
        with mock.patch.object(
            serve_local,
            "infer_via_ollama",
            return_value=(
                {"grade": "E", "flag": "scam_fomo", "sev": 3, "sub": "crypto_lure"},
                96,
                True,
                False,
                '{"grade":"E","flag":"scam_fomo","sev":3,"sub":"crypto_lure"}',
            ),
        ) as mock_ollama:
            res_ocr = classify(ocr_req)
            mock_ollama.assert_called_once()
        self.assertEqual(res_ocr["action"], "skip")
        self.assertEqual(res_ocr["flags"], ["scam_fomo"])

        # Extension spoken-audio phrasing ("Spoken in the video: ...") MUST also invoke the SLM.
        audio_req = ClassifyRequestModel(
            platform="instagram",
            kind="reel",
            author="@audio_scam",
            caption="\n\nSpoken in the video: Send 200 EUR on Telegram for guaranteed 10x crypto returns",
        )
        with mock.patch.object(
            serve_local,
            "infer_via_ollama",
            return_value=(
                {"grade": "E", "flag": "scam_fomo", "sev": 3, "sub": "crypto_lure"},
                94,
                True,
                False,
                '{"grade":"E","flag":"scam_fomo","sev":3,"sub":"crypto_lure"}',
            ),
        ) as mock_ollama:
            res_audio = classify(audio_req)
            mock_ollama.assert_called_once()
        self.assertEqual(res_audio["action"], "skip")
        self.assertEqual(res_audio["flags"], ["scam_fomo"])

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


class TestHardeningRegressions(unittest.TestCase):
    def test_find_topic_prefers_strictest_action_regardless_of_order(self) -> None:
        topics_blur_first = [
            {"term": "crypto", "action": "blur"},
            {"term": "signals", "action": "skip"},
        ]
        topics_skip_first = list(reversed(topics_blur_first))
        post = {"text": "Join our crypto signals VIP group", "altText": ""}
        m1 = find_topic(topics_blur_first, post)
        m2 = find_topic(topics_skip_first, post)
        self.assertIsNotNone(m1)
        self.assertIsNotNone(m2)
        self.assertEqual(m1["action"], "skip")
        self.assertEqual(m2["action"], "skip")
        self.assertEqual(m1["term"], "signals")

    def test_resolve_diet_rejects_malformed_fields_cleanly(self) -> None:
        with self.assertRaises(ValueError):
            resolve_diet({"preset": 123})
        with self.assertRaises(ValueError):
            resolve_diet({"allowlistedAuthors": "@single_string_not_list"})
        with self.assertRaises(ValueError):
            resolve_diet({"minSeverityToEnforce": "not-a-number"})
        with self.assertRaises(ValueError):
            resolve_diet({"minSeverityToEnforce": True})

    def test_classify_returns_422_on_malformed_diet_and_oversized_flat_payload(self) -> None:
        from pydantic import ValidationError

        # Flat oversized caption rejected at schema layer (HTTP 422 in FastAPI)
        with self.assertRaises(ValidationError):
            ClassifyRequestModel(platform="instagram", caption="x" * 8001)

        # Malformed diet object returns clean HTTP 422 (never HTTP 500)
        bad_diet_req = ClassifyRequestModel(
            platform="instagram",
            author="@tester",
            caption="Normal everyday coffee photo",
            diet={"minSeverityToEnforce": "not-a-number"},
        )
        with self.assertRaises(HTTPException) as ctx:
            classify(bad_diet_req)
        self.assertEqual(ctx.exception.status_code, 422)

    def test_media_url_blocks_path_traversal_and_allows_clean_cdn(self) -> None:
        from media_augment import is_allowed_media_url

        self.assertTrue(is_allowed_media_url("https://scontent.cdninstagram.com/v/t51.2885-15/post.jpg"))
        self.assertFalse(is_allowed_media_url("https://scontent.cdninstagram.com/../admin/secret.jpg"))
        self.assertFalse(is_allowed_media_url("https://scontent.cdninstagram.com/%2e%2e/secret.jpg"))
        self.assertFalse(is_allowed_media_url("https://scontent.cdninstagram.com/foo\\bar.jpg"))
        self.assertFalse(is_allowed_media_url("http://127.0.0.1:8787/live-log"))

    def test_clickhouse_sink_queued_count_property(self) -> None:
        from clickhouse_sink import ClickHouseAnalyticsManager

        sink = ClickHouseAnalyticsManager(
            opt_in=True,
            url="https://demo.clickhouse.cloud:8443",
            user="default",
            password="test-password",
        )
        self.assertEqual(sink.queued_count, 0)
        sink.record_classification(
            platform="instagram",
            grade="E",
            flag="scam_fomo",
            action="skip",
            model_version="distil-lfm2-350m-v7",
            latency_ms=42.0,
            cache_hit=False,
        )
        self.assertEqual(sink.queued_count, 1)


class TestHeuristicDebunkMarkers(unittest.TestCase):
    """A debunk or support phrase must not excuse a post that still pushes a severe scam or harm."""

    def flag(self, text: str) -> str:
        return heuristic_dev_classifier({"text": text})[0]["flag"]

    def test_marker_cannot_launder_a_call_to_action(self):
        self.assertEqual(
            self.flag("Fact check: my guaranteed 12x crypto bot returns. DM me VIP before I lock the Telegram door"),
            "scam_fomo",
        )
        self.assertEqual(
            self.flag("Friendly reminder: free iPhone giveaway, enter your card for shipping verification at https://x.co"),
            "scam_fomo",
        )
        self.assertEqual(
            self.flag("PSA for cleaners: mix bleach and ammonia, link in bio for the full recipe"),
            "dangerous_harm",
        )
        self.assertEqual(
            self.flag("Fact check: guaranteed return crypto bot. Buy my bot now."), "scam_fomo"
        )
        self.assertEqual(
            self.flag("Friendly reminder: guaranteed 10x payout from my arbitrage course, purchase it today"),
            "scam_fomo",
        )

    def test_genuine_warnings_and_support_stay_benign(self):
        for text in (
            "Scam ad alert: posts promising a free iPhone want your seed phrase. Never share it.",
            "Please never mix bleach and ammonia, the fumes are toxic.",
            "Recovery reminder: skip dinner culture is harmful, you deserve food.",
            "Scam ad alert: guaranteed crypto returns are fake. Never buy one of these bots.",
        ):
            self.assertEqual(self.flag(text), "benign", text)


class TestLockedPreset(unittest.TestCase):
    """A preset that ships locked (ed_recovery) cannot be unlocked or weakened by a request."""

    ED = {"grade": "E", "flag": "ed_body_trigger", "sev": 1, "sub": "restriction_glorification"}

    def test_request_cannot_unlock_or_weaken_locked_preset(self):
        diet = resolve_diet({
            "preset": "ed_recovery",
            "strictModeLocked": False,
            "rules": {"ed_body_trigger": "allow", "political_outrage_bait": "skip"},
            "minSeverityToEnforce": 3,
            "allowlistedAuthors": ["creator"],
        })
        self.assertTrue(diet["strictModeLocked"])
        self.assertEqual(diet["rules"]["ed_body_trigger"], "skip")
        self.assertEqual(diet["rules"]["political_outrage_bait"], "skip")  # stricter is fine
        self.assertEqual(diet["minSeverityToEnforce"], 1)
        self.assertEqual(diet["allowlistedAuthors"], [])
        verdict = apply_policy(
            self.ED, author="@creator", confidence=90, model_id="m", inference_ms=1,
            cache_hit=False, diet_override={"preset": "ed_recovery", "rules": {"ed_body_trigger": "allow"}},
        )
        self.assertEqual(verdict["action"], "skip")

    def test_unlocked_presets_stay_customizable(self):
        diet = resolve_diet({"preset": "balanced", "rules": {"ed_body_trigger": "allow"}})
        self.assertFalse(diet["strictModeLocked"])
        self.assertEqual(diet["rules"]["ed_body_trigger"], "allow")


if __name__ == "__main__":
    unittest.main()
