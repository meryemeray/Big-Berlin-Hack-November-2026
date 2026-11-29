"""Thread-safe, atomic local persistence for the active NutriGuard UserDietConfig.

Stored outside the repository at ``~/.nutriguard/active_diet.json`` (overridable via
the ``NUTRIGUARD_DIET_PATH`` environment variable for isolated tests).

Security & Contract Guardrails:
  - Strict validation against ``shared/contracts.ts`` and ``policy_engine.py`` rules.
  - Valid actions: ``allow | warn | blur | skip`` (``benign`` always stays ``allow``).
  - Valid sensitivity: ``0..100`` (optional) and ``minSeverityToEnforce``: ``1 | 2 | 3``.
  - Max 100 allowlisted authors (normalized, deduplicated, safe character set).
  - ``alwaysShowFollowing``: boolean (default ``true``).
  - ``customTopics``: max 30 ``{term, action}``, terms are plain words or phrases and
    actions ``blur | skip`` (see ``policy_engine.normalize_topic``).
  - NEVER trusts ``strictModeLocked`` from untrusted client payloads (preserves the
    trusted persisted lock state so clients can neither escalate nor bypass strict mode).
  - Atomic writes via same-directory temporary file + ``fsync`` + ``os.replace``.
"""

from __future__ import annotations

import copy
import json
import math
import os
import tempfile
import threading
from pathlib import Path
from typing import Any, Literal, NotRequired, TypedDict

from policy_engine import (
    DIET_PRESETS,
    MAX_TOPICS,
    NUTRI_GRADES,
    TOPIC_ACTIONS,
    normalize_author,
    normalize_topic,
)

MAX_ALLOWLISTED_AUTHORS = 100
MAX_AUTHOR_LENGTH = 80
ALLOWED_AUTHOR_PUNCTUATION = frozenset("._' -")

EnforceAction = Literal["allow", "warn", "blur", "skip"]
DietPresetId = Literal[
    "balanced",
    "ed_recovery",
    "low_outrage",
    "calm_feed",
    "anti_scam",
    "custom",
]

VALID_ACTIONS: frozenset[str] = frozenset(("allow", "warn", "blur", "skip"))
VALID_PRESETS: frozenset[str] = frozenset(DIET_PRESETS.keys()) | {"custom"}
VALID_FLAGS: frozenset[str] = frozenset(DIET_PRESETS["balanced"]["rules"].keys())


class UserDietConfig(TypedDict):
    """Canonical persisted diet shape compatible with ``shared/contracts.ts``."""

    preset: DietPresetId
    rules: dict[str, EnforceAction]
    minSeverityToEnforce: Literal[1, 2, 3]
    allowlistedAuthors: list[str]
    strictModeLocked: bool
    sensitivity: NotRequired[int]
    alwaysShowFollowing: NotRequired[bool]
    customTopics: NotRequired[list[dict[str, str]]]
    maxGrade: NotRequired[Literal["A", "B", "C", "D", "E"]]


class DietValidationError(ValueError):
    """Raised when an incoming diet payload violates schema or security constraints."""


def default_diet() -> dict[str, Any]:
    """Return a fresh deep copy of the default ``balanced`` diet profile."""
    return copy.deepcopy(DIET_PRESETS["balanced"])


def resolve_diet_path(explicit_path: str | Path | None = None) -> Path:
    """Resolve the active diet file path (explicit > ``NUTRIGUARD_DIET_PATH`` > home)."""
    if explicit_path is not None:
        return Path(explicit_path).expanduser().resolve()
    env_path = os.environ.get("NUTRIGUARD_DIET_PATH", "").strip()
    if env_path:
        return Path(env_path).expanduser().resolve()
    return (Path.home() / ".nutriguard" / "active_diet.json").resolve()


def _sensitivity_to_min_severity(sensitivity: int) -> int:
    """Map a 0..100 sensitivity slider to ``minSeverityToEnforce`` (1=High, 2=Med, 3=Low)."""
    if sensitivity >= 67:
        return 1
    if sensitivity >= 34:
        return 2
    return 3


def _validate_author(raw: Any) -> str:
    if not isinstance(raw, str):
        raise DietValidationError("Each allowlisted author must be a string.")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in raw):
        raise DietValidationError("Allowlisted author cannot contain control characters.")
    collapsed = " ".join(normalize_author(raw).split())
    if not collapsed:
        raise DietValidationError("Allowlisted author handles cannot be empty.")
    if len(collapsed) > MAX_AUTHOR_LENGTH:
        raise DietValidationError(
            f"Allowlisted author exceeds max length ({MAX_AUTHOR_LENGTH} chars)."
        )
    if not all(ch.isalnum() or ch in ALLOWED_AUTHOR_PUNCTUATION for ch in collapsed):
        raise DietValidationError(
            f"Allowlisted author contains unsupported characters: {collapsed!r}"
        )
    return collapsed


def validate_diet_payload(
    payload: Any,
    *,
    current_strict_locked: bool = False,
    trust_strict_mode_locked: bool = False,
) -> dict[str, Any]:
    """Validate and normalize an incoming diet payload.

    Parameters
    ----------
    payload:
        Candidate JSON object representing a ``UserDietConfig``.
    current_strict_locked:
        Trusted server-side ``strictModeLocked`` value to preserve when client
        payloads are untrusted.
    trust_strict_mode_locked:
        ONLY ``True`` when reading the local trusted persistence file from disk.
        Must always be ``False`` for client/HTTP payloads.
    """
    if not isinstance(payload, dict):
        raise DietValidationError("Diet payload must be a JSON object.")

    raw_preset = payload.get("preset", "balanced")
    if not isinstance(raw_preset, str) or raw_preset not in VALID_PRESETS:
        raise DietValidationError(
            f"Invalid preset {raw_preset!r}. Expected one of: {', '.join(sorted(VALID_PRESETS))}."
        )

    base = DIET_PRESETS.get(raw_preset, DIET_PRESETS["balanced"])
    merged_rules: dict[str, str] = dict(base["rules"])

    if "rules" in payload and payload["rules"] is not None:
        raw_rules = payload["rules"]
        if not isinstance(raw_rules, dict):
            raise DietValidationError("'rules' must be an object mapping flags to actions.")
        for flag, action in raw_rules.items():
            if not isinstance(flag, str) or flag not in VALID_FLAGS:
                raise DietValidationError(f"Unknown content flag in rules: {flag!r}.")
            if not isinstance(action, str) or action not in VALID_ACTIONS:
                raise DietValidationError(
                    f"Invalid action {action!r} for flag {flag!r}. "
                    f"Expected one of: allow, warn, blur, skip."
                )
            merged_rules[flag] = action

    # Benign content is always allowed.
    merged_rules["benign"] = "allow"

    sensitivity: int | None = None
    if "sensitivity" in payload and payload["sensitivity"] is not None:
        raw_sens = payload["sensitivity"]
        if isinstance(raw_sens, bool) or not isinstance(raw_sens, (int, float)):
            raise DietValidationError("'sensitivity' must be a number between 0 and 100.")
        if not math.isfinite(raw_sens) or raw_sens < 0 or raw_sens > 100:
            raise DietValidationError("'sensitivity' must be between 0 and 100.")
        sensitivity = int(round(raw_sens))

    if "minSeverityToEnforce" in payload and payload["minSeverityToEnforce"] is not None:
        raw_min_sev = payload["minSeverityToEnforce"]
        if isinstance(raw_min_sev, bool) or not isinstance(raw_min_sev, int):
            raise DietValidationError("'minSeverityToEnforce' must be an integer (1, 2, or 3).")
        if raw_min_sev not in (1, 2, 3):
            raise DietValidationError("'minSeverityToEnforce' must be 1, 2, or 3.")
        min_sev = raw_min_sev
    elif sensitivity is not None:
        min_sev = _sensitivity_to_min_severity(sensitivity)
    else:
        min_sev = int(base["minSeverityToEnforce"])

    allowlist: list[str] = []
    if "allowlistedAuthors" in payload and payload["allowlistedAuthors"] is not None:
        raw_authors = payload["allowlistedAuthors"]
        if not isinstance(raw_authors, list):
            raise DietValidationError("'allowlistedAuthors' must be a list of strings.")
        if len(raw_authors) > MAX_ALLOWLISTED_AUTHORS:
            raise DietValidationError(
                f"'allowlistedAuthors' cannot exceed {MAX_ALLOWLISTED_AUTHORS} entries."
            )
        seen: set[str] = set()
        for entry in raw_authors:
            normalized = _validate_author(entry)
            if normalized not in seen:
                seen.add(normalized)
                allowlist.append(normalized)

    if trust_strict_mode_locked and isinstance(payload.get("strictModeLocked"), bool):
        strict_locked = payload["strictModeLocked"]
    else:
        # Security invariant: NEVER trust strictModeLocked from untrusted client payloads.
        strict_locked = bool(current_strict_locked)

    always_show_following = True
    if "alwaysShowFollowing" in payload and payload["alwaysShowFollowing"] is not None:
        if not isinstance(payload["alwaysShowFollowing"], bool):
            raise DietValidationError("'alwaysShowFollowing' must be true or false.")
        always_show_following = payload["alwaysShowFollowing"]

    topics: list[dict[str, str]] = []
    if "customTopics" in payload and payload["customTopics"] is not None:
        raw_topics = payload["customTopics"]
        if not isinstance(raw_topics, list):
            raise DietValidationError("'customTopics' must be a list of {term, action} objects.")
        if len(raw_topics) > MAX_TOPICS:
            raise DietValidationError(f"'customTopics' cannot exceed {MAX_TOPICS} entries.")
        seen_terms: set[str] = set()
        for entry in raw_topics:
            raw_term = entry.get("term") if isinstance(entry, dict) else entry
            action = entry.get("action", "blur") if isinstance(entry, dict) else "blur"
            term = normalize_topic(raw_term)
            if term is None:
                raise DietValidationError(f"Invalid topic {raw_term!r}: use a word or short phrase.")
            if action not in TOPIC_ACTIONS:
                raise DietValidationError(f"Invalid action {action!r} for topic {term!r}: blur or skip.")
            if term not in seen_terms:
                seen_terms.add(term)
                topics.append({"term": term, "action": action})

    max_grade = "E"
    if "maxGrade" in payload and payload["maxGrade"] is not None:
        raw_grade = payload["maxGrade"]
        if not isinstance(raw_grade, str) or raw_grade.strip().upper() not in NUTRI_GRADES:
            raise DietValidationError("'maxGrade' must be one of A, B, C, D, E.")
        max_grade = raw_grade.strip().upper()

    validated: dict[str, Any] = {
        "preset": raw_preset,
        "rules": merged_rules,
        "minSeverityToEnforce": min_sev,
        "allowlistedAuthors": allowlist,
        "strictModeLocked": strict_locked,
        "alwaysShowFollowing": always_show_following,
        "customTopics": topics,
        "maxGrade": max_grade,
    }
    if sensitivity is not None:
        validated["sensitivity"] = sensitivity
    return validated


class DietStore:
    """Thread-safe, atomically persisted store for the user's active diet configuration."""

    def __init__(self, path: str | Path | None = None) -> None:
        self._path = resolve_diet_path(path)
        self._lock = threading.RLock()
        self._diet: dict[str, Any] = self._load_from_disk()

    @property
    def path(self) -> Path:
        return self._path

    def get(self) -> dict[str, Any]:
        """Return a deep copy of the currently active diet profile."""
        with self._lock:
            return copy.deepcopy(self._diet)

    def reload(self) -> dict[str, Any]:
        """Re-read the active diet from disk, falling back to ``balanced`` on error."""
        with self._lock:
            self._diet = self._load_from_disk()
            return copy.deepcopy(self._diet)

    def update(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Validate and atomically persist an untrusted client diet payload."""
        with self._lock:
            validated = validate_diet_payload(
                payload,
                current_strict_locked=bool(self._diet.get("strictModeLocked", False)),
                trust_strict_mode_locked=False,
            )
            self._write_atomic(validated)
            self._diet = validated
            return copy.deepcopy(self._diet)

    def reset(self) -> dict[str, Any]:
        """Reset filters to ``balanced`` while preserving ``strictModeLocked``."""
        with self._lock:
            fresh = default_diet()
            fresh["strictModeLocked"] = bool(self._diet.get("strictModeLocked", False))
            self._write_atomic(fresh)
            self._diet = fresh
            return copy.deepcopy(self._diet)

    def _load_from_disk(self) -> dict[str, Any]:
        if not self._path.exists():
            return default_diet()
        try:
            raw = json.loads(self._path.read_text(encoding="utf-8"))
            return validate_diet_payload(
                raw,
                current_strict_locked=False,
                trust_strict_mode_locked=True,
            )
        except Exception:
            return default_diet()

    def _write_atomic(self, diet: dict[str, Any]) -> None:
        # Owner-only directory (0700) + file (0600) because filter presets and custom topics can
        # reveal sensitive mental-health or eating-disorder recovery needs on shared machines.
        self._path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        if os.name != "nt":
            try:
                os.chmod(self._path.parent, 0o700)
            except OSError:
                pass
        serialized = json.dumps(diet, indent=2, sort_keys=False) + "\n"
        # Same-directory mkstemp + fsync + atomic os.replace prevents partial/corrupt filter files
        # on crash and avoids symlink attacks against predictable `.tmp` filenames.
        fd, tmp_name = tempfile.mkstemp(
            prefix=".active_diet.",
            suffix=".tmp",
            dir=str(self._path.parent),
        )
        tmp_path = Path(tmp_name)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                handle.write(serialized)
                handle.flush()
                os.fsync(handle.fileno())
            if os.name != "nt":
                os.chmod(tmp_path, 0o600)
            os.replace(tmp_path, self._path)
        except Exception:
            tmp_path.unlink(missing_ok=True)
            raise
