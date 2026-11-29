"""The NutriGuard desktop app's 2FA privacy lock and strict mode, enforced by the local bridges.

Why this exists:
  A user's content filters (eating-disorder recovery presets, mental-health toggles, custom trigger
  topics) reveal deeply sensitive personal information. Even though NutriGuard runs 100% locally
  with no cloud account, anyone with physical access to the laptop could otherwise open
  ``http://127.0.0.1:8787/admin/diet`` or ``/live-log`` to inspect or weaken those filters.

How it works:
  The desktop app (``desktop-app/src/main/app-lock.ts``) writes ``~/.nutriguard/desktop-lock.json``
  (mode ``0600``, overridable via ``NUTRIGUARD_DESKTOP_LOCK_PATH`` in tests)::

      {"version": 1, "strictMode": false, "unlockedUntil": 1795900000, "key": "<64 hex chars>"}

  ``unlockedUntil`` (epoch seconds) is renewed every 30 s while the app is unlocked and set to 0
  on lock/quit, so a quit or crashed app fails closed ("logged out") within ~90 s.

  While the app is locked, or strict mode is on, mutating admin routes (``PUT /admin/diet``,
  ``POST /admin/model``, ``POST /admin/cache/clear``, telemetry controls) and per-request filter
  overrides only accept requests signed by the desktop app with an ``X-NutriGuard-Unlock``
  HMAC-SHA256 token (same format as ``src/lib/partners/vonage.ts``) for scope ``bridge_diet``.
  The desktop app keeps pushing saved filters in the background while locked so browsing stays
  protected; meanwhile ``GET /admin/diet``, ``GET /live-log``, ``GET /analytics/stats``, and
  ``/health``'s ``activePreset`` are hidden from unsigned callers. Because ``X-NutriGuard-Unlock``
  is intentionally omitted from the bridge CORS ``allow_headers``, no browser tab or extension can
  send it.

  Everything here is read-only and fails closed: an unreadable or corrupt lock file cannot be
  distinguished from tampering, so it counts as locked and strict.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import math
import os
import re
import time
from pathlib import Path
from typing import Any

UNLOCK_HEADER = "X-NutriGuard-Unlock"
BRIDGE_SCOPE = "bridge_diet"
STRICT_DETAIL = "Strict mode is on. Change your filters in the NutriGuard app."
LOCKED_DETAIL = "NutriGuard is locked. Unlock the app to see or change your filters."
_HEX_KEY_RE = re.compile(r"^[0-9a-fA-F]{64}\Z")
_B64URL_RE = re.compile(r"^[A-Za-z0-9_-]{1,2048}\Z")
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
        # Fail closed: unreadable permissions or I/O errors must not disable the lock.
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
        and math.isfinite(unlocked_until)
        and unlocked_until > current
    )
    valid_key = key if isinstance(key, str) and _HEX_KEY_RE.match(key) else None
    return {
        "strictMode": data.get("strictMode") is not False,
        "locked": not unlocked,
        "key": valid_key,
    }


def strict_mode_on(path: Path | None = None) -> bool:
    return bool(read_lock(path)["strictMode"])


def _b64url_decode(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def verify_unlock_token(token: str, scope: str, key: str, now: float | None = None) -> bool:
    """Authenticate-then-decode HMAC-SHA256 verification matching ``src/lib/partners/vonage.ts``."""
    if not isinstance(token, str) or not isinstance(key, str) or not key:
        return False
    parts = token.split(".")
    if len(parts) != 2:
        return False
    payload, signature = parts
    # Reject non-base64url characters strictly before computing the MAC so input cannot be smuggled.
    if not _B64URL_RE.match(payload) or not _B64URL_RE.match(signature):
        return False
    expected = (
        base64.urlsafe_b64encode(
            hmac.new(key.encode("utf-8"), payload.encode("ascii"), hashlib.sha256).digest()
        )
        .rstrip(b"=")
        .decode("ascii")
    )
    # Constant-time MAC check BEFORE JSON decoding prevents timing side-channels and parser abuse.
    if not hmac.compare_digest(expected, signature):
        return False
    try:
        decoded = json.loads(_b64url_decode(payload).decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return False
    if not isinstance(decoded, dict) or decoded.get("scope") != scope:
        return False
    exp = decoded.get("exp")
    if isinstance(exp, bool) or not isinstance(exp, (int, float)) or not math.isfinite(exp):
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
