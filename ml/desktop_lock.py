"""The NutriGuard desktop app's lock and strict mode, for the local bridges.

The desktop app (desktop-app/src/main/app-lock.ts) writes ``~/.nutriguard/desktop-lock.json``
(``NUTRIGUARD_DESKTOP_LOCK_PATH`` overrides it, e.g. in tests)::

    {"version": 1, "strictMode": false, "unlockedUntil": 1795900000, "key": "<64 hex chars>"}

``unlockedUntil`` (epoch seconds) is renewed while the app is unlocked and 0 while it is
locked, so a quit or crashed app reads as locked ("logged out") within ~90 s.

While the app is locked, or strict mode is on, ``PUT /admin/diet`` only takes filters the app
signed: an ``X-NutriGuard-Unlock`` header with an HMAC-SHA256 unlock token (the team's format
from src/lib/partners/vonage.ts) for the scope ``bridge_diet``. The app keeps pushing your
saved filters while locked, so they stay applied. While locked, the bridge also hides your
filters (``GET /admin/diet``) and recent posts (``GET /live-log``) from anyone who opens the
address in a browser. The header isn't in the CORS allowlist, so browsers can't send it.

Everything here is read-only and fails closed: an unreadable file can't be told apart from
tampering, so it counts as locked and strict. A missing file means no lock is set up.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time
from pathlib import Path
from typing import Any

UNLOCK_HEADER = "X-NutriGuard-Unlock"
BRIDGE_SCOPE = "bridge_diet"
STRICT_DETAIL = "Strict mode is on. Change your filters in the NutriGuard app."
LOCKED_DETAIL = "NutriGuard is locked. Unlock the app to see or change your filters."
_KEY_LENGTH = 64
_BROKEN: dict[str, Any] = {"strictMode": True, "locked": True, "key": None}


def lock_path() -> Path:
    override = os.environ.get("NUTRIGUARD_DESKTOP_LOCK_PATH", "").strip()
    if override:
        return Path(override).expanduser()
    return Path.home() / ".nutriguard" / "desktop-lock.json"


def read_lock(path: Path | None = None, now: float | None = None) -> dict[str, Any]:
    """``{"strictMode": bool, "locked": bool, "key": str | None}``."""
    target = path or lock_path()
    try:
        raw = target.read_text(encoding="utf-8")
    except FileNotFoundError:
        return {"strictMode": False, "locked": False, "key": None}
    except OSError:
        return dict(_BROKEN)
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return dict(_BROKEN)
    if not isinstance(data, dict):
        return dict(_BROKEN)
    key = data.get("key")
    unlocked_until = data.get("unlockedUntil")
    current = now if now is not None else time.time()
    unlocked = (
        isinstance(unlocked_until, (int, float))
        and not isinstance(unlocked_until, bool)
        and unlocked_until > current
    )
    return {
        "strictMode": data.get("strictMode") is not False,
        "locked": not unlocked,
        "key": key if isinstance(key, str) and len(key) == _KEY_LENGTH else None,
    }


def strict_mode_on(path: Path | None = None) -> bool:
    return bool(read_lock(path)["strictMode"])


def _b64url_decode(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def verify_unlock_token(token: str, scope: str, key: str, now: float | None = None) -> bool:
    """Same check as ``verifyUnlockToken`` in src/lib/partners/vonage.ts."""
    parts = token.split(".")
    if len(parts) != 2:
        return False
    payload, signature = parts
    expected = (
        base64.urlsafe_b64encode(
            hmac.new(key.encode("utf-8"), payload.encode("ascii", "ignore"), hashlib.sha256).digest()
        )
        .rstrip(b"=")
        .decode("ascii")
    )
    if not hmac.compare_digest(expected, signature):
        return False
    try:
        decoded = json.loads(_b64url_decode(payload).decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return False
    if not isinstance(decoded, dict) or decoded.get("scope") != scope:
        return False
    exp = decoded.get("exp")
    if isinstance(exp, bool) or not isinstance(exp, (int, float)):
        return False
    return exp >= int(now if now is not None else time.time())


def _signed(token: str | None, state: dict[str, Any]) -> bool:
    key = state["key"]
    return bool(token and key and verify_unlock_token(token, BRIDGE_SCOPE, key))


def diet_change_refusal(token: str | None, path: Path | None = None) -> str | None:
    """Why a filter change is refused (locked or strict and not signed by the app), or None."""
    state = read_lock(path)
    if not (state["locked"] or state["strictMode"]) or _signed(token, state):
        return None
    return LOCKED_DETAIL if state["locked"] else STRICT_DETAIL


def private_read_refusal(token: str | None, path: Path | None = None) -> str | None:
    """Why your filters or recent posts are hidden (app locked), or None."""
    state = read_lock(path)
    if not state["locked"] or _signed(token, state):
        return None
    return LOCKED_DETAIL


def diet_change_allowed(token: str | None, path: Path | None = None) -> bool:
    return diet_change_refusal(token, path) is None
