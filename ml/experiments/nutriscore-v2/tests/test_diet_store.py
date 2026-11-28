"""Unit tests for thread-safe atomic DietStore persistence and strict validation."""

from __future__ import annotations

import json
import math
import os
import sys
import tempfile
import threading
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from diet_store import (
    MAX_ALLOWLISTED_AUTHORS,
    DietStore,
    DietValidationError,
    default_diet,
    resolve_diet_path,
    validate_diet_payload,
)
from policy_engine import DIET_PRESETS, apply_policy


class DietStoreTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.diet_file = Path(self._tmp.name) / "nested" / "active_diet.json"
        self._prev_env = os.environ.get("NUTRIGUARD_DIET_PATH")

    def tearDown(self) -> None:
        if self._prev_env is None:
            os.environ.pop("NUTRIGUARD_DIET_PATH", None)
        else:
            os.environ["NUTRIGUARD_DIET_PATH"] = self._prev_env
        self._tmp.cleanup()

    def test_defaults_to_balanced_without_creating_file(self) -> None:
        store = DietStore(self.diet_file)
        self.assertEqual(store.get(), DIET_PRESETS["balanced"])
        self.assertFalse(self.diet_file.exists())

    def test_env_override_and_default_home_path(self) -> None:
        os.environ["NUTRIGUARD_DIET_PATH"] = str(self.diet_file)
        self.assertEqual(resolve_diet_path(), self.diet_file.resolve())
        store = DietStore()
        self.assertEqual(store.path, self.diet_file.resolve())

        os.environ.pop("NUTRIGUARD_DIET_PATH", None)
        expected_home = (Path.home() / ".nutriguard" / "active_diet.json").resolve()
        self.assertEqual(resolve_diet_path(), expected_home)

    def test_atomic_persistence_and_reload(self) -> None:
        store = DietStore(self.diet_file)
        saved = store.update(
            {
                "preset": "low_outrage",
                "rules": {"political_outrage_bait": "skip", "dark_pattern_urgency": "blur"},
                "minSeverityToEnforce": 2,
                "allowlistedAuthors": ["@Jane.Doe", "JANE.DOE", "  @Alice_Smith  "],
            }
        )
        self.assertEqual(saved["preset"], "low_outrage")
        self.assertEqual(saved["rules"]["political_outrage_bait"], "skip")
        self.assertEqual(saved["rules"]["dark_pattern_urgency"], "blur")
        self.assertEqual(saved["rules"]["benign"], "allow")
        self.assertEqual(saved["minSeverityToEnforce"], 2)
        self.assertEqual(saved["allowlistedAuthors"], ["jane.doe", "alice_smith"])
        self.assertFalse(saved["strictModeLocked"])

        # No leftover temp files in directory.
        files = [p.name for p in self.diet_file.parent.iterdir()]
        self.assertEqual(files, ["active_diet.json"])

        # Re-open from disk in a brand-new DietStore instance.
        reloaded = DietStore(self.diet_file).get()
        self.assertEqual(reloaded, saved)

    def test_returned_copies_do_not_mutate_store(self) -> None:
        store = DietStore(self.diet_file)
        snapshot = store.get()
        snapshot["rules"]["scam_fomo"] = "allow"
        snapshot["allowlistedAuthors"].append("attacker")
        self.assertEqual(store.get()["rules"]["scam_fomo"], "skip")
        self.assertEqual(store.get()["allowlistedAuthors"], [])

    def test_never_trusts_strict_mode_locked_from_client_payload(self) -> None:
        store = DietStore(self.diet_file)
        # Client cannot escalate strictModeLocked to True even via ed_recovery preset.
        saved = store.update({"preset": "ed_recovery", "strictModeLocked": True})
        self.assertFalse(saved["strictModeLocked"])
        self.assertEqual(saved["rules"]["ed_body_trigger"], "skip")

        # When trusted on-disk state has strictModeLocked=True, client cannot clear it.
        locked_disk = default_diet()
        locked_disk["strictModeLocked"] = True
        self.diet_file.parent.mkdir(parents=True, exist_ok=True)
        self.diet_file.write_text(json.dumps(locked_disk), encoding="utf-8")

        locked_store = DietStore(self.diet_file)
        self.assertTrue(locked_store.get()["strictModeLocked"])
        after_client_put = locked_store.update({"preset": "balanced", "strictModeLocked": False})
        self.assertTrue(after_client_put["strictModeLocked"])
        after_reset = locked_store.reset()
        self.assertTrue(after_reset["strictModeLocked"])

    def test_rejects_invalid_actions_and_flags(self) -> None:
        with self.assertRaises(DietValidationError):
            validate_diet_payload("not-a-dict")
        with self.assertRaises(DietValidationError):
            validate_diet_payload({"preset": "unknown_preset"})
        with self.assertRaises(DietValidationError):
            validate_diet_payload({"rules": "not-a-dict"})
        with self.assertRaises(DietValidationError):
            validate_diet_payload({"rules": {"unknown_flag": "blur"}})
        with self.assertRaises(DietValidationError):
            validate_diet_payload({"rules": {"scam_fomo": "delete"}})
        with self.assertRaises(DietValidationError):
            validate_diet_payload({"rules": {"benign": "explode"}})

        # Valid action on benign is accepted syntactically but always coerced to allow.
        benign_coerced = validate_diet_payload({"rules": {"benign": "skip"}})
        self.assertEqual(benign_coerced["rules"]["benign"], "allow")

    def test_sensitivity_validation_and_mapping(self) -> None:
        high = validate_diet_payload({"sensitivity": 90})
        self.assertEqual(high["sensitivity"], 90)
        self.assertEqual(high["minSeverityToEnforce"], 1)

        med = validate_diet_payload({"sensitivity": 50})
        self.assertEqual(med["sensitivity"], 50)
        self.assertEqual(med["minSeverityToEnforce"], 2)

        low = validate_diet_payload({"sensitivity": 0})
        self.assertEqual(low["sensitivity"], 0)
        self.assertEqual(low["minSeverityToEnforce"], 3)

        exact_100 = validate_diet_payload({"sensitivity": 100})
        self.assertEqual(exact_100["sensitivity"], 100)
        self.assertEqual(exact_100["minSeverityToEnforce"], 1)

        for bad in (-1, -0.1, 100.1, 101, math.nan, math.inf, True, False, "50"):
            with self.assertRaises(DietValidationError, msg=f"Should reject sensitivity={bad!r}"):
                validate_diet_payload({"sensitivity": bad})

        for bad_sev in (0, 4, -1, True, False, 1.5, "2"):
            with self.assertRaises(
                DietValidationError, msg=f"Should reject minSeverityToEnforce={bad_sev!r}"
            ):
                validate_diet_payload({"minSeverityToEnforce": bad_sev})

    def test_allowlisted_authors_cap_and_validation(self) -> None:
        max_authors = [f"@user_{i}" for i in range(MAX_ALLOWLISTED_AUTHORS)]
        ok = validate_diet_payload({"allowlistedAuthors": max_authors})
        self.assertEqual(len(ok["allowlistedAuthors"]), MAX_ALLOWLISTED_AUTHORS)

        too_many = [f"user_{i}" for i in range(MAX_ALLOWLISTED_AUTHORS + 1)]
        with self.assertRaises(DietValidationError):
            validate_diet_payload({"allowlistedAuthors": too_many})

        for bad in (
            "single_string",
            [123],
            [""],
            ["@@@"],
            ["<script>alert(1)</script>"],
            ["user\nname"],
            ["a" * 81],
        ):
            with self.assertRaises(DietValidationError, msg=f"Should reject {bad!r}"):
                validate_diet_payload({"allowlistedAuthors": bad})

    def test_corrupt_disk_file_recovers_to_balanced(self) -> None:
        self.diet_file.parent.mkdir(parents=True, exist_ok=True)
        self.diet_file.write_text("{corrupt json", encoding="utf-8")
        store = DietStore(self.diet_file)
        self.assertEqual(store.get(), DIET_PRESETS["balanced"])

        # Invalid schema on disk also recovers safely.
        self.diet_file.write_text(json.dumps({"rules": {"scam_fomo": "destroy"}}), encoding="utf-8")
        self.assertEqual(store.reload(), DIET_PRESETS["balanced"])

    def test_thread_safe_concurrent_updates(self) -> None:
        store = DietStore(self.diet_file)
        errors: list[Exception] = []
        presets = ["balanced", "low_outrage", "calm_feed", "anti_scam"]

        def worker(idx: int) -> None:
            try:
                for step in range(15):
                    preset = presets[(idx + step) % len(presets)]
                    store.update(
                        {
                            "preset": preset,
                            "allowlistedAuthors": [f"author_{idx}_{step}"],
                            "sensitivity": (idx * 17 + step * 7) % 101,
                        }
                    )
                    current = store.get()
                    self.assertIn(current["preset"], presets)
            except Exception as exc:  # pragma: no cover - surfaced below
                errors.append(exc)

        threads = [threading.Thread(target=worker, args=(i,)) for i in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        self.assertEqual(errors, [])
        on_disk = json.loads(self.diet_file.read_text(encoding="utf-8"))
        self.assertIn(on_disk["preset"], presets)
        self.assertFalse(on_disk["strictModeLocked"])

    def test_integrates_with_policy_engine_apply_policy(self) -> None:
        store = DietStore(self.diet_file)
        perception = {
            "grade": "E",
            "flag": "political_outrage_bait",
            "sev": 3,
            "sub": "partisan_ragebait",
        }
        # Default balanced preset blurs political outrage.
        v1 = apply_policy(
            perception,
            author="@angry_pundit",
            confidence=90,
            model_id="distil-lfm2-350m-v1",
            inference_ms=4.0,
            cache_hit=True,
            diet_override=store.get(),
        )
        self.assertEqual(v1["action"], "blur")

        # Switching to low_outrage skips political outrage immediately.
        store.update({"preset": "low_outrage"})
        v2 = apply_policy(
            perception,
            author="@angry_pundit",
            confidence=90,
            model_id="distil-lfm2-350m-v1",
            inference_ms=0.1,
            cache_hit=True,
            diet_override=store.get(),
        )
        self.assertEqual(v2["action"], "skip")

        # Allowlisting the author overrides to allow.
        store.update({"preset": "low_outrage", "allowlistedAuthors": ["@Angry_Pundit"]})
        v3 = apply_policy(
            perception,
            author="@angry_pundit",
            confidence=90,
            model_id="distil-lfm2-350m-v1",
            inference_ms=0.1,
            cache_hit=True,
            diet_override=store.get(),
        )
        self.assertEqual(v3["action"], "allow")


if __name__ == "__main__":
    unittest.main()
