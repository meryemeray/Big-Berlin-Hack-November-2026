"""Deterministic <0.1ms Local Diet Policy Engine (Python mirror of shared/policy.ts).

Why perception and policy are decoupled:
  The local SLM emits only a user-invariant 4-key perception tuple (`grade`, `flag`, `sev`, `sub`).
  All enforcement actions, Nutri-Score limits, custom topics, and UI explanations are computed
  deterministically here so (1) user diet edits re-evaluate cached posts in <0.1 ms with zero
  re-inference, and (2) UI explanations can never be hallucinated or prompt-injected by the SLM.
"""

from __future__ import annotations

import re
from functools import lru_cache
from typing import Any

# How strict each action is, so a topic match can only make a verdict stricter.
ACTION_STRICTNESS = {"allow": 0, "warn": 1, "blur": 2, "skip": 3}
TOPIC_ACTIONS = ("blur", "skip")
# Nutri-Score grades from best to worst. The user's limit ("show posts up to C") blurs worse ones.
NUTRI_GRADES = ("A", "B", "C", "D", "E")
MAX_TOPICS = 30
MAX_TOPIC_CHARS = 40
# Letters (any script), digits, spaces, apostrophes and hyphens: "cat", "climate change", "k-pop".
_TOPIC_RE = re.compile(r"^[^\W_](?:[\w '’-]*[^\W_])?$")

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


def normalize_grade(raw: Any) -> str:
    """A–E, case-insensitive; anything else means no limit ("E")."""
    grade = raw.strip().upper() if isinstance(raw, str) else ""
    return grade if grade in NUTRI_GRADES else "E"


def normalize_author(author: str) -> str:
    return author.strip().lower().lstrip("@")


def normalize_topic(raw: Any) -> str | None:
    """ " #Climate   Change " → "climate change"; None if it isn't a plain word or phrase."""
    if not isinstance(raw, str):
        return None
    term = " ".join(raw.strip().lstrip("#").lower().split())
    if not term or len(term) > MAX_TOPIC_CHARS or not _TOPIC_RE.match(term):
        return None
    return term


def sanitize_topics(raw: Any) -> list[dict[str, str]]:
    """User topics as [{term, action}], deduplicated, at most MAX_TOPICS. Bad entries are dropped."""
    topics: list[dict[str, str]] = []
    seen: set[str] = set()
    for entry in raw if isinstance(raw, list) else []:
        term_raw, action = (entry.get("term"), entry.get("action")) if isinstance(entry, dict) else (entry, None)
        term = normalize_topic(term_raw)
        if term is None or term in seen:
            continue
        seen.add(term)
        topics.append({"term": term, "action": action if action in TOPIC_ACTIONS else "blur"})
        if len(topics) >= MAX_TOPICS:
            break
    return topics


# Hashtags can't be split into words, so a topic counts as a hashtag *prefix* only when it is
# long enough to be specific ("#cryptocurrency" for "crypto"). Shorter topics ("ai", "cat")
# need the hashtag to be the topic itself or to visibly start a new word after it:
# "#CatsOfInstagram", "#AI_art", "#ai2026", but not "#airbnb", "#aid" or "#category".
MIN_PREFIX_TOPIC_CHARS = 4
_HASHTAG_RE = re.compile(r"#(\w+)")


@lru_cache(maxsize=256)
def _topic_pattern(term: str) -> re.Pattern[str]:
    # Plain text: "cat" matches "cat", "Cats", "cat's" and Instagram's image description
    # "May be an image of cat", but not "category" or "education". "climate change" also
    # matches "climate-change".
    body = r"[\s_-]*".join(re.escape(word) for word in term.split())
    return re.compile(rf"(?<![#\w]){body}(?:s|es)?(?!\w)", re.IGNORECASE)


def hashtag_matches(term: str, tag: str) -> bool:
    """Whether hashtag `tag` (without "#", original case) is about `term` (normalized topic)."""
    joined = "".join(term.split())
    low = tag.lower()
    if low in (joined, f"{joined}s", f"{joined}es"):
        return True
    if not low.startswith(joined):
        return False
    if len(joined) >= MIN_PREFIX_TOPIC_CHARS:
        return True
    rest = tag[len(joined):]
    if rest[:1] in ("s", "S") and len(rest) > 1:
        rest = rest[1:]  # plural before the next word: "#CatsOfInstagram"
    # ALL-CAPS tags ("#AIRBNB") carry no word boundaries to read.
    return not tag.isupper() and (rest[:1].isupper() or rest[:1].isdigit() or rest[:1] == "_")


def find_topic(topics: list[dict[str, str]], post: dict[str, Any] | None) -> dict[str, str] | None:
    """The first user topic found in the post's caption (incl. hashtags and the Reel transcript
    the extension adds), image description or metadata."""
    if not topics or not post:
        return None
    alt = post.get("altText", "")
    if isinstance(alt, list):
        alt = " ".join(a for a in alt if isinstance(a, str))
    blob = " \n ".join(
        str(part) for part in (post.get("text", ""), alt, post.get("metadataSummary", "")) if part
    )
    if not blob.strip():
        return None
    hashtags = _HASHTAG_RE.findall(blob)
    best: dict[str, str] | None = None
    for topic in topics:
        if _topic_pattern(topic["term"]).search(blob) or any(
            hashtag_matches(topic["term"], tag) for tag in hashtags
        ):
            # Pick the strictest matching topic (`skip` > `blur`) so rule ordering never weakens filters.
            if best is None or ACTION_STRICTNESS.get(topic["action"], 0) > ACTION_STRICTNESS.get(best["action"], 0):
                best = topic
                if best["action"] == "skip":
                    return best
    return best


def resolve_diet(diet_override: dict[str, Any] | None = None) -> dict[str, Any]:
    if diet_override is not None and not isinstance(diet_override, dict):
        raise ValueError("diet must be an object")
    raw_preset = (diet_override or {}).get("preset", "balanced")
    if raw_preset is not None and not isinstance(raw_preset, str):
        raise ValueError("preset must be a string")
    preset_id = raw_preset or "balanced"
    base = DIET_PRESETS.get(preset_id, DIET_PRESETS["balanced"])
    # A preset that ships locked (ed_recovery) is a commitment the user made while calm: a request
    # can never unlock it, and while it is locked a request can only make its rules stricter.
    base_locked = bool(base["strictModeLocked"])
    merged_rules = dict(base["rules"])
    if diet_override and isinstance(diet_override.get("rules"), dict):
        for k, v in diet_override["rules"].items():
            if k in merged_rules and v in ("allow", "warn", "blur", "skip"):
                if base_locked and ACTION_STRICTNESS[v] < ACTION_STRICTNESS[base["rules"][k]]:
                    continue
                merged_rules[k] = v
    raw_allowlist = (diet_override or {}).get("allowlistedAuthors", base["allowlistedAuthors"])
    if raw_allowlist is None:
        raw_allowlist = []
    elif not isinstance(raw_allowlist, list):
        raise ValueError("allowlistedAuthors must be a list")
    allowlist = [
        normalize_author(a)
        for a in raw_allowlist
        if isinstance(a, str) and a.strip()
    ]
    raw_min_sev = (diet_override or {}).get("minSeverityToEnforce", base["minSeverityToEnforce"])
    if isinstance(raw_min_sev, bool) or raw_min_sev is None:
        raise ValueError("minSeverityToEnforce must be an integer 1..3")
    min_sev = int(raw_min_sev)
    min_sev = max(1, min(3, min_sev))
    if base_locked:
        min_sev = min(min_sev, int(base["minSeverityToEnforce"]))
        allowlist = list(base["allowlistedAuthors"])
    always_show_following = (diet_override or {}).get("alwaysShowFollowing", True)
    return {
        "preset": preset_id,
        "rules": merged_rules,
        "minSeverityToEnforce": min_sev,
        "allowlistedAuthors": allowlist,
        "strictModeLocked": base_locked
        or bool((diet_override or {}).get("strictModeLocked", base["strictModeLocked"])),
        # Posts from accounts the user follows (Instagram) or 1st-degree connections (LinkedIn)
        # skip the content categories. Ads, paid partnerships and suggested posts never do.
        "alwaysShowFollowing": always_show_following if isinstance(always_show_following, bool) else True,
        # The user's own words ("cat"); they apply to every post, followed accounts included.
        "customTopics": sanitize_topics((diet_override or {}).get("customTopics")),
        # Worst Nutri-Score grade the user still wants to see; "E" shows everything.
        "maxGrade": normalize_grade((diet_override or {}).get("maxGrade")),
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
    post: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """`post` (canonical post dict) enables the user's topics and the "people I follow" rule."""
    diet = resolve_diet(diet_override)
    flag = perception["flag"]
    sev = int(perception["sev"])
    sub = perception["sub"]
    grade = perception["grade"]

    followed = bool(
        diet["alwaysShowFollowing"]
        and post
        and post.get("isFollowing") is True
        and not post.get("isSponsored")
        and not post.get("isSuggested")
    )
    norm_author = normalize_author(author)
    allowlisted = bool(norm_author and norm_author in diet["allowlistedAuthors"])
    if allowlisted:
        action = "allow"
    elif followed:
        action = "allow"
    elif flag == "benign" or sev < diet["minSeverityToEnforce"]:
        action = "allow"
    else:
        action = diet["rules"].get(flag, "warn")

    explanation = SUB_EXPLANATIONS.get(sub, SUB_EXPLANATIONS["none"])
    title = FLAG_TITLES.get(flag, "Content Notice")
    # The user's Nutri-Score limit: a post graded worse than it is at least blurred. Like the
    # categories, it doesn't apply to people the user follows or explicitly allowlisted authors.
    max_grade = diet["maxGrade"]
    below_limit = (
        not followed
        and not allowlisted
        and grade in NUTRI_GRADES
        and NUTRI_GRADES.index(grade) > NUTRI_GRADES.index(max_grade)
    )
    if below_limit and ACTION_STRICTNESS["blur"] > ACTION_STRICTNESS.get(action, 0):
        action = "blur"
        title = "Below your Nutri-Score limit"
        explanation = f"Nutri-Score {grade}: you only show posts graded A–{max_grade}."
    # Custom topics apply even to followed/allowlisted accounts and are strictly monotonic
    # (they can only tighten an action, never downgrade a `skip` into a `blur`).
    topic = find_topic(diet["customTopics"], post)
    if topic and ACTION_STRICTNESS[topic["action"]] > ACTION_STRICTNESS.get(action, 0):
        action = topic["action"]
        title = "Your topic"
        explanation = f"Matches your topic “{topic['term']}”."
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
        "title": title,
        "explanation": explanation,
        "reason": explanation,
        # Which of the user's topics decided the action, and whether the author is followed.
        "topic": topic["term"] if topic and title == "Your topic" else None,
        "followed": followed,
        "modelId": model_id,
        "inferenceMs": round(float(inference_ms), 2),
        "cacheHit": bool(cache_hit),
        "offline": True,
    }
