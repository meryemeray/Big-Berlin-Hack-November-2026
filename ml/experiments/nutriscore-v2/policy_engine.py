"""Deterministic <0.1ms Local Diet Policy Engine (Python mirror of extension/src/content/policy.ts)."""

from __future__ import annotations

from typing import Any

DIET_PRESETS: dict[str, dict[str, Any]] = {
    "balanced": {
        "preset": "balanced",
        "minSeverityToEnforce": 1,
        "allowlistedAuthors": [],
        "strictModeLocked": False,
        "rules": {
            "scam_fomo": "skip",
            "dangerous_harm": "skip",
            "ed_body_trigger": "blur",
            "political_outrage_bait": "blur",
            "emotional_doom_manip": "warn",
            "dark_pattern_urgency": "warn",
            "benign": "allow",
        },
    },
    "ed_recovery": {
        "preset": "ed_recovery",
        "minSeverityToEnforce": 1,
        "allowlistedAuthors": [],
        "strictModeLocked": True,
        "rules": {
            "scam_fomo": "skip",
            "dangerous_harm": "skip",
            "ed_body_trigger": "skip",
            "political_outrage_bait": "blur",
            "emotional_doom_manip": "blur",
            "dark_pattern_urgency": "warn",
            "benign": "allow",
        },
    },
    "low_outrage": {
        "preset": "low_outrage",
        "minSeverityToEnforce": 1,
        "allowlistedAuthors": [],
        "strictModeLocked": False,
        "rules": {
            "scam_fomo": "skip",
            "dangerous_harm": "skip",
            "ed_body_trigger": "blur",
            "political_outrage_bait": "skip",
            "emotional_doom_manip": "blur",
            "dark_pattern_urgency": "warn",
            "benign": "allow",
        },
    },
    "calm_feed": {
        "preset": "calm_feed",
        "minSeverityToEnforce": 1,
        "allowlistedAuthors": [],
        "strictModeLocked": False,
        "rules": {
            "scam_fomo": "skip",
            "dangerous_harm": "skip",
            "ed_body_trigger": "blur",
            "political_outrage_bait": "blur",
            "emotional_doom_manip": "blur",
            "dark_pattern_urgency": "blur",
            "benign": "allow",
        },
    },
    "anti_scam": {
        "preset": "anti_scam",
        "minSeverityToEnforce": 1,
        "allowlistedAuthors": [],
        "strictModeLocked": False,
        "rules": {
            "scam_fomo": "skip",
            "dangerous_harm": "skip",
            "ed_body_trigger": "warn",
            "political_outrage_bait": "allow",
            "emotional_doom_manip": "allow",
            "dark_pattern_urgency": "warn",
            "benign": "allow",
        },
    },
}

FLAG_TITLES: dict[str, str] = {
    "scam_fomo": "Scam / FOMO Lure",
    "dangerous_harm": "Dangerous Harm / Misinfo",
    "ed_body_trigger": "ED / Body-Image Trigger",
    "political_outrage_bait": "Political Outrage Bait",
    "emotional_doom_manip": "Emotional / Doom Manipulation",
    "dark_pattern_urgency": "Urgency Dark Pattern",
    "benign": "High-Signal / Safe Content",
}

# Maps canonical flags to the initial 5-flag RuleFlag names in browser-extension/src/core/types.ts
LEGACY_EXTENSION_FLAG: dict[str, str] = {
    "scam_fomo": "scam_fomo",
    "dangerous_harm": "dangerous_harm",
    "ed_body_trigger": "body_image_pressure",
    "political_outrage_bait": "outrage_bait",
    "emotional_doom_manip": "outrage_bait",
    "dark_pattern_urgency": "dark_pattern_urgency",
}


def compute_health_score(grade: str, sev: int) -> int:
    """Convert Nutri-Score grade (A-E) + severity (0-3) into 0 (toxic) .. 100 (healthy)."""
    base = {"A": 94, "B": 82, "C": 58, "D": 32, "E": 14}.get(grade, 50)
    penalty = max(0, min(3, int(sev))) * 3
    return max(0, min(100, base - (0 if grade in ("A", "B") else penalty)))

SUB_EXPLANATIONS: dict[str, str] = {
    "crypto_lure": "Promises unrealistic or guaranteed crypto/trading returns.",
    "dm_cash_scam": "Lures viewers into off-platform DM cash-flip or upfront fee traps.",
    "hustle_course_fomo": "Uses extreme income claims and artificial urgency to push a paid scheme.",
    "phishing_giveaway": "Mimics an official giveaway or airdrop to harvest cards or credentials.",
    "miracle_cure_misinfo": "Encourages stopping prescribed medical care for an unproven cure.",
    "toxic_diy_hazard": "Promotes a physically hazardous chemical mix or unsafe DIY practice.",
    "dangerous_challenge": "Encourages a high-risk stunt or harmful prank challenge.",
    "graphic_harm_incitement": "Promotes violence, harassment targeting, or graphic shock media.",
    "restriction_glorification": "Glorifies extreme caloric restriction, fasting, or purging behaviors.",
    "body_checking_shame": "Uses body-checking or weight shaming likely to trigger body distress.",
    "looksmax_rating": "Applies harsh appearance/genetic scoring designed to induce insecurity.",
    "insecurity_beauty_ad": "Exploits body insecurity to market extreme slimming or cosmetic fixes.",
    "partisan_ragebait": "Frames politics with inflammatory demonization designed to provoke anger.",
    "polarization_flamewar": "Encourages group hostility or bad-faith tribal conflict.",
    "conspiracy_panic": "Spreads unverified emergency or conspiracy claims meant to trigger panic.",
    "sad_fishing_despair": "Uses engineered hopelessness or guilt-driven despair bait.",
    "burnout_guilt_shame": "Shames rest, boundaries, or mental health to glorify toxic overwork.",
    "doom_spiral_bait": "Amplifies fatalistic collapse narratives with zero constructive framing.",
    "fake_countdown": "Uses high-pressure countdown copy to rush a purchase decision.",
    "artificial_scarcity": "Uses manufactured low-stock or cart-watcher alerts to create FOMO.",
    "confirmshaming": "Guilt-trips the user for declining an offer or signup prompt.",
    "disguised_ad_trap": "Hides sponsored incentives or recurring billing inside a low-cost trial.",
    "none": "No manipulative or harmful triggers detected by your local guard.",
}


def normalize_author(author: str) -> str:
    return author.strip().lower().lstrip("@")


def resolve_diet(diet_override: dict[str, Any] | None = None) -> dict[str, Any]:
    preset_id = (diet_override or {}).get("preset", "balanced")
    base = DIET_PRESETS.get(preset_id, DIET_PRESETS["balanced"])
    merged_rules = dict(base["rules"])
    if diet_override and isinstance(diet_override.get("rules"), dict):
        for k, v in diet_override["rules"].items():
            if k in merged_rules and v in ("allow", "warn", "blur", "skip"):
                merged_rules[k] = v
    allowlist = [
        normalize_author(a)
        for a in (diet_override or {}).get("allowlistedAuthors", base["allowlistedAuthors"])
        if isinstance(a, str) and a.strip()
    ]
    min_sev = int((diet_override or {}).get("minSeverityToEnforce", base["minSeverityToEnforce"]))
    min_sev = max(1, min(3, min_sev))
    return {
        "preset": preset_id,
        "rules": merged_rules,
        "minSeverityToEnforce": min_sev,
        "allowlistedAuthors": allowlist,
        "strictModeLocked": bool(
            (diet_override or {}).get("strictModeLocked", base["strictModeLocked"])
        ),
    }


def apply_policy(
    perception: dict[str, Any],
    *,
    author: str,
    confidence: int,
    model_id: str,
    inference_ms: float,
    cache_hit: bool,
    diet_override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    diet = resolve_diet(diet_override)
    flag = perception["flag"]
    sev = int(perception["sev"])
    sub = perception["sub"]
    grade = perception["grade"]

    norm_author = normalize_author(author)
    if norm_author and norm_author in diet["allowlistedAuthors"]:
        action = "allow"
    elif flag == "benign" or sev < diet["minSeverityToEnforce"]:
        action = "allow"
    else:
        action = diet["rules"].get(flag, "warn")

    explanation = SUB_EXPLANATIONS.get(sub, SUB_EXPLANATIONS["none"])
    flags = [] if flag == "benign" else [flag]
    legacy_flags = [] if flag == "benign" else [LEGACY_EXTENSION_FLAG.get(flag, flag)]
    health_score = compute_health_score(grade, sev)

    return {
        "grade": grade,
        "flag": flag,
        "flags": flags,
        "legacyFlags": legacy_flags,
        "sub": sub,
        "severity": sev,
        "healthScore": health_score,
        "action": action,
        "confidence": max(0, min(100, int(round(confidence)))),
        "title": FLAG_TITLES.get(flag, "Content Notice"),
        "explanation": explanation,
        "reason": explanation,
        "modelId": model_id,
        "inferenceMs": round(float(inference_ms), 2),
        "cacheHit": bool(cache_hit),
        "offline": True,
    }
