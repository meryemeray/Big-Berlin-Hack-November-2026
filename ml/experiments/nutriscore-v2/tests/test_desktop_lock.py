"""Strict mode from the desktop app: PUT /admin/diet only takes filters the app signed."""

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

    def write_lock(self, strict: bool, key: str = KEY) -> None:
        self.lock_file.write_text(json.dumps({"version": 1, "strictMode": strict, "key": key}))

    def test_token_from_node_verifies(self) -> None:
        self.assertTrue(verify_unlock_token(NODE_TOKEN, BRIDGE_SCOPE, KEY, now=4102444700))
        self.assertFalse(verify_unlock_token(NODE_TOKEN, BRIDGE_SCOPE, KEY, now=4102444801))
        self.assertFalse(verify_unlock_token(NODE_TOKEN, "other_scope", KEY, now=4102444700))
        self.assertFalse(verify_unlock_token(NODE_TOKEN, BRIDGE_SCOPE, "b" * 64, now=4102444700))
        self.assertFalse(verify_unlock_token(NODE_TOKEN + "x", BRIDGE_SCOPE, KEY, now=4102444700))
        self.assertFalse(verify_unlock_token("not-a-token", BRIDGE_SCOPE, KEY))

    def test_no_lock_file_means_no_strict_mode(self) -> None:
        self.assertEqual(read_lock(), {"strictMode": False, "key": None})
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
        self.assertEqual(self.client.put("/admin/diet", json=self.diet).status_code, 423)


if __name__ == "__main__":
    unittest.main()
