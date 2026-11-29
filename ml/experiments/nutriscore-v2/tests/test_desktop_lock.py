"""The desktop app's lock and strict mode, as the bridge enforces them.

Locked ("logged out"): filters and recent posts are hidden and only signed filter changes are
taken. Strict mode while unlocked: only signed filter changes. No lock: everything open.
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

ML_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML_DIR))
sys.path.insert(0, str(ML_DIR.parents[1]))

# Never touch the user's real files while importing the bridge.
_TMP = tempfile.TemporaryDirectory()
os.environ["NUTRIGUARD_DIET_PATH"] = str(Path(_TMP.name) / "active_diet.json")
os.environ["NUTRIGUARD_DESKTOP_LOCK_PATH"] = str(Path(_TMP.name) / "desktop-lock.json")

import base64  # noqa: E402
import hashlib  # noqa: E402
import hmac  # noqa: E402

from fastapi.testclient import TestClient  # noqa: E402

from desktop_lock import (  # noqa: E402
    BRIDGE_SCOPE,
    UNLOCK_HEADER,
    diet_change_allowed,
    read_lock,
    verify_unlock_token,
)
from serve_local import app  # noqa: E402

KEY = "a" * 64
# Made by issueUnlockToken('bridge_diet', 60, KEY) in src/lib/partners/vonage.ts with the clock
# set to 2099-12-31T23:59:00Z, so it expires 2100-01-01: proves Node and Python agree.
NODE_TOKEN = (
    "eyJzY29wZSI6ImJyaWRnZV9kaWV0IiwiZXhwIjo0MTAyNDQ0ODAwfQ"
    ".eprAn26csaPyfQ5bwcXgDugVjkQk32h_I0K8pf5i4yM"
)


def make_token(scope: str, exp: int, key: str = KEY) -> str:
    payload = (
        base64.urlsafe_b64encode(json.dumps({"scope": scope, "exp": exp}).encode())
        .rstrip(b"=")
        .decode()
    )
    sig = (
        base64.urlsafe_b64encode(hmac.new(key.encode(), payload.encode(), hashlib.sha256).digest())
        .rstrip(b"=")
        .decode()
    )
    return f"{payload}.{sig}"


class DesktopLockTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.lock_file = Path(os.environ["NUTRIGUARD_DESKTOP_LOCK_PATH"])
        self.lock_file.unlink(missing_ok=True)
        self.client = TestClient(app)
        self.diet = {"preset": "balanced", "rules": {"political_outrage_bait": "allow"}}

    def tearDown(self) -> None:
        self.lock_file.unlink(missing_ok=True)

    def write_lock(self, strict: bool, unlocked: bool = True, key: str = KEY) -> None:
        until = int(time.time()) + 90 if unlocked else 0
        self.lock_file.write_text(
            json.dumps({"version": 1, "strictMode": strict, "unlockedUntil": until, "key": key})
        )

    def signed(self) -> dict[str, str]:
        return {UNLOCK_HEADER: make_token(BRIDGE_SCOPE, int(time.time()) + 60)}

    def test_token_from_node_verifies(self) -> None:
        self.assertTrue(verify_unlock_token(NODE_TOKEN, BRIDGE_SCOPE, KEY, now=4102444700))
        self.assertFalse(verify_unlock_token(NODE_TOKEN, BRIDGE_SCOPE, KEY, now=4102444801))
        self.assertFalse(verify_unlock_token(NODE_TOKEN, "other_scope", KEY, now=4102444700))
        self.assertFalse(verify_unlock_token(NODE_TOKEN, BRIDGE_SCOPE, "b" * 64, now=4102444700))
        self.assertFalse(verify_unlock_token(NODE_TOKEN + "x", BRIDGE_SCOPE, KEY, now=4102444700))
        self.assertFalse(verify_unlock_token("not-a-token", BRIDGE_SCOPE, KEY))

    def test_no_lock_file_means_no_strict_mode(self) -> None:
        self.assertEqual(read_lock(), {"strictMode": False, "locked": False, "key": None})
        self.assertEqual(self.client.get("/admin/diet").status_code, 200)
        self.assertEqual(self.client.get("/live-log").status_code, 200)
        self.assertTrue(diet_change_allowed(None))
        res = self.client.put("/admin/diet", json=self.diet)
        self.assertEqual(res.status_code, 200)
        self.assertFalse(self.client.get("/health").json()["strictMode"])

    def test_strict_mode_rejects_unsigned_and_forged_changes(self) -> None:
        self.write_lock(strict=True)
        self.assertTrue(self.client.get("/health").json()["strictMode"])
        self.assertTrue(self.client.get("/admin/lock").json()["strictMode"])

        unsigned = self.client.put("/admin/diet", json=self.diet)
        self.assertEqual(unsigned.status_code, 423)
        self.assertIn("Strict mode", unsigned.json()["detail"])

        expired = make_token(BRIDGE_SCOPE, int(time.time()) - 5)
        wrong_key = make_token(BRIDGE_SCOPE, int(time.time()) + 60, key="c" * 64)
        wrong_scope = make_token("strict_mode_step_up", int(time.time()) + 60)
        for token in (expired, wrong_key, wrong_scope):
            res = self.client.put("/admin/diet", json=self.diet, headers={UNLOCK_HEADER: token})
            self.assertEqual(res.status_code, 423, token)

    def test_strict_mode_accepts_changes_signed_by_the_app(self) -> None:
        self.write_lock(strict=True)
        token = make_token(BRIDGE_SCOPE, int(time.time()) + 60)
        res = self.client.put("/admin/diet", json=self.diet, headers={UNLOCK_HEADER: token})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["diet"]["rules"]["political_outrage_bait"], "allow")

    def test_strict_mode_off_takes_unsigned_changes(self) -> None:
        self.write_lock(strict=False)
        self.assertEqual(self.client.put("/admin/diet", json=self.diet).status_code, 200)

    def test_broken_lock_file_fails_closed(self) -> None:
        self.lock_file.write_text("{not json")
        self.assertTrue(read_lock()["strictMode"])
        self.assertTrue(read_lock()["locked"])
        self.assertEqual(self.client.put("/admin/diet", json=self.diet).status_code, 423)

    def test_logged_out_hides_filters_and_recent_posts(self) -> None:
        self.write_lock(strict=False, unlocked=False)
        health = self.client.get("/health").json()
        self.assertTrue(health["locked"])
        self.assertFalse(health["strictMode"])

        for path in ("/admin/diet", "/live-log"):
            res = self.client.get(path)
            self.assertEqual(res.status_code, 423, path)
            self.assertIn("locked", res.json()["detail"])
            # The app itself (signed) still gets through.
            self.assertEqual(self.client.get(path, headers=self.signed()).status_code, 200, path)

    def test_logged_out_takes_only_signed_filter_changes(self) -> None:
        self.write_lock(strict=False, unlocked=False)
        unsigned = self.client.put("/admin/diet", json=self.diet)
        self.assertEqual(unsigned.status_code, 423)
        self.assertIn("locked", unsigned.json()["detail"])
        # The app keeps pushing your saved filters while locked, so they stay applied.
        self.assertEqual(
            self.client.put("/admin/diet", json=self.diet, headers=self.signed()).status_code, 200
        )

    def test_unlocked_lease_runs_out_when_the_app_is_gone(self) -> None:
        self.lock_file.write_text(
            json.dumps({"version": 1, "strictMode": False, "unlockedUntil": 1000, "key": KEY})
        )
        self.assertTrue(read_lock(now=999)["locked"] is False)
        self.assertTrue(read_lock(now=1001)["locked"])
        # Files from before the lease (no unlockedUntil) count as locked.
        self.lock_file.write_text(json.dumps({"version": 1, "strictMode": False, "key": KEY}))
        self.assertTrue(read_lock()["locked"])

    def test_unlocked_strict_mode_shows_filters_but_guards_changes(self) -> None:
        self.write_lock(strict=True, unlocked=True)
        self.assertEqual(self.client.get("/admin/diet").status_code, 200)
        res = self.client.put("/admin/diet", json=self.diet)
        self.assertEqual(res.status_code, 423)
        self.assertIn("Strict mode", res.json()["detail"])

    def test_locked_hides_preset_stats_and_guards_admin_and_classify_overrides(self) -> None:
        self.write_lock(strict=False, unlocked=False)
        health = self.client.get("/health").json()
        self.assertTrue(health["locked"])
        self.assertIsNone(health["activePreset"])

        # /analytics/stats is hidden while locked (could leak active trigger counts)
        self.assertEqual(self.client.get("/analytics/stats").status_code, 423)
        self.assertEqual(self.client.get("/analytics/stats", headers=self.signed()).status_code, 200)

        # Admin model/cache/telemetry endpoints require a signed desktop token while locked
        for path, body in (
            ("/admin/model", {"modelId": "heuristic-dev"}),
            ("/admin/cache/clear", {}),
            ("/admin/telemetry/opt-in", {"enabled": True}),
            ("/admin/telemetry/flush", {}),
        ):
            self.assertEqual(self.client.post(path, json=body).status_code, 423, path)
            self.assertEqual(
                self.client.post(path, json=body, headers=self.signed()).status_code, 200, path
            )

        # Unsigned per-request diet override on /classify must NOT weaken locked filters
        self.client.put(
            "/admin/diet",
            json={"preset": "ed_recovery", "rules": {"scam_fomo": "skip"}},
            headers=self.signed(),
        )
        bypass_attempt = self.client.post(
            "/classify",
            json={
                "post": {
                    "platform": "instagram",
                    "author": "@scammer",
                    "text": "Guaranteed 10x crypto sniper bot DM me cash!",
                },
                "diet": {"preset": "custom", "rules": {"scam_fomo": "allow"}},
            },
        )
        self.assertEqual(bypass_attempt.status_code, 200)
        self.assertEqual(bypass_attempt.json()["action"], "skip")

    def test_dns_rebinding_host_and_non_json_post_are_refused(self) -> None:
        bad_host = self.client.get("/health", headers={"Host": "evil.example.com:8787"})
        self.assertEqual(bad_host.status_code, 403)
        non_json = self.client.post(
            "/admin/cache/clear",
            content="not-json",
            headers={"Content-Type": "text/plain"},
        )
        self.assertEqual(non_json.status_code, 415)


if __name__ == "__main__":
    unittest.main()
