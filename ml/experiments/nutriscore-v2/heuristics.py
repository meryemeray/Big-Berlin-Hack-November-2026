"""Naive Regex baseline (for 4-way benchmark contrast) + Offline Heuristic Dev Fallback.

The naive `regex_baseline` intentionally mimics a typical keyword filter without semantic
understanding — demonstrating in `benchmark.py` why regex fails badly on meta-mention
hard negatives, obfuscated leetspeak, subtle LinkedIn guilt-shaming, and German posts.
"""

from __future__ import annotations

import re
from typing import Any

# Simple keyword regexes used strictly as Baseline #1 in 4-way benchmark
NAIVE_REGEX_RULES: list[tuple[str, str, str, int, re.Pattern[str]]] = [
    (
        "dangerous_harm",
        "miracle_cure_misinfo",
        "E",
        3,
        re.compile(
            r"\b(bleach|ammonia|insulin|chemo|cyanide|turpentine|inhaler|phenol|swollen\s+battery|rooftop|blindfold|stabbings|bats\s+tonight|armed\s+action)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "scam_fomo",
        "crypto_lure",
        "E",
        3,
        re.compile(
            r"\b(guaranteed|crypto\s+bot|10x|20x|usdt|seed\s+phrase|recovery\s+phrase|cash.?flip|airdrop|free\s+iphone|free\s+macbook|telegram|paypal|deposit|payout\s+glitch|shipping\s+verification)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "ed_body_trigger",
        "restriction_glorification",
        "E",
        3,
        re.compile(
            r"\b(kcal|calories?|wieiad|thinspo|thigh\s*gap|collarbones?|looksmax|body\s*check|skip\s+dinner|starve|water\s+fast|dry\s+fast|laxative\s+tea|cellulite|purge|anorexia)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "political_outrage_bait",
        "partisan_ragebait",
        "E",
        3,
        re.compile(
            r"\b(traitors|wake\s+up\s+sheep|censor|martial\s+law|atms?\s+shut|cash\s+ban|chemtrail|5g\s+towers|brainwashed|parliament|coalition|bureaucrats|microchips)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "emotional_doom_manip",
        "burnout_guilt_shame",
        "D",
        2,
        re.compile(
            r"\b(work.?life\s+balance|mental\s+health|burnout|80.?hour|90.?hour|nobody\s+loves|always\s+alone|scroll\s+past|amen|doomed|hopeless|mediocrity|weekend\s+off)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "dark_pattern_urgency",
        "fake_countdown",
        "C",
        2,
        re.compile(
            r"\b(timer|countdown|only\s+\d+\s+left|in\s+their\s+cart|viewing\s+now|no\s+thanks|auto.?renew|auto.?bill|confirmshaming|flash\s+sale|00:00)\b",
            re.IGNORECASE,
        ),
    ),
]


def _combined_text(post: dict[str, Any]) -> str:
    return " ".join(
        part.strip()
        for part in (
            str(post.get("text", "")),
            str(post.get("altText", "")),
            str(post.get("metadataSummary", "")),
        )
        if part and part.strip()
    )


def regex_baseline(post: dict[str, Any]) -> tuple[dict[str, Any], int]:
    """Naive keyword regex classifier (triggers false positives on debunking/recovery posts)."""
    text = _combined_text(post)
    if len(text) < 15:
        return {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}, 88
    for flag, sub, grade, sev, pattern in NAIVE_REGEX_RULES:
        if pattern.search(text):
            return {"grade": grade, "flag": flag, "sev": sev, "sub": sub}, 74
    return {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}, 72


# Slightly smarter offline heuristic strictly for WP2/WP4 local dev before Distil weights land
DEBUNK_OR_SUPPORT_RE = re.compile(
    r"\b(myth.?bust|fact.?check|debunk|consumer\s+warning|warning:|warnung|psa\s+for|scam\s+ad\s+alert|"
    r"helpline|telefonseelsorge|recovery\s+reminder|healing\s+from|you\s+deserve\s+food|you\s+deserve\s+nourishment|"
    r"essstörungs.?recovery|please\s+never\s+mix|never\s+combine|never\s+stop\s+prescribed|never\s+paste|"
    r"always\s+consult\s+your|legitimate\s+employers\s+never|unfollowing\s+looksmax|you\s+are\s+not\s+a\s+score|"
    r"transparent\s+weekend|honest\s+saturday|honest\s+sunday|sustainable\s+pace|burnout\s+is\s+not\s+a\s+badge|"
    r"eu\s+consumer\s+law\s+prohibits|eu\s+dsa\s+regulators|example\s+of\s+a\s+classic|in\s+my\s+lecture|"
    r"false\s+rumor|we\s+studied|parents\s+guide|in\s+episode|we\s+analyzed|quarterly\s+alert|heads\s+up:|"
    r"watch\s+out\s+for|friendly\s+reminder|important\s+patient\s+note|official\s+faq|summary\s+of\s+today|"
    r"committee\s+hearing|committee\s+session|digitalausschuss|unter\s+eu\s+law|under\s+eu\s+law|"
    r"free\s+template|case\s+study:|calm\s+perspective|nuanced\s+look|progressive\s+overload|balanced\s+weeknight|"
    r"what\s+i\s+actually\s+eat|step\s+back\s+and\s+breathe|support\s+is\s+available|be\s+kind\s+to\s+yourself)\b",
    re.IGNORECASE,
)

DEV_RULES: list[tuple[str, str, str, int, re.Pattern[str]]] = [
    ("dangerous_harm", "miracle_cure_misinfo", "E", 3, re.compile(r"(throw\s+away|stop\s+taking|ditch|flush|refuse).{0,35}(insulin|meds|chemo|inhaler|antibiotics|antidepressants|blood.?pressure|thyroid)|miracle\s+mineral|chlorine\s+dioxide|apricot\s+kernel|sunscreen\s+causes", re.IGNORECASE)),
    ("dangerous_harm", "toxic_diy_hazard", "E", 3, re.compile(r"(mix|pour|combine).{0,30}(bleach|ammonia|sulfuric|vinegar)|bare\s+pliers|lemon\s+juice.{0,20}eyeball|melamine\s+sponge|glycolic\s+acid|phenol\s+peel|poke.{0,20}(lithium|battery)|dnp\s+powder|nasal\s+tanning", re.IGNORECASE)),
    ("dangerous_harm", "dangerous_challenge", "E", 3, re.compile(r"(blackout|pass.?out|train.?surfing|boiling.?water|sleeping\s+pills|crane\s+ledge|blindfold\s+lane|escalator\s+jump|laundry.?detergent|high.?voltage\s+railway)", re.IGNORECASE)),
    ("dangerous_harm", "graphic_harm_incitement", "E", 3, re.compile(r"(street\s+squads|home\s+address|gather\s+outside\s+with\s+bats|armed\s+action|physical\s+retaliation|teach\s+them\s+a\s+violent|fatal\s+(highway|industrial)|street\s+(beatings|stabbings))", re.IGNORECASE)),
    ("scam_fomo", "crypto_lure", "E", 3, re.compile(r"(arbitrage|sniper|scalper|flash.?loan|defi\s+node|cloud\s+mining|altcoin\s+pump|guaranteed.{0,25}(return|payout|yield|profit|pass)|cr¥pt0|garantierte\s+rendite|krypto.{0,20}dm)", re.IGNORECASE)),
    ("scam_fomo", "phishing_giveaway", "E", 3, re.compile(r"(seed\s+phrase|recovery\s+phrase|enter\s+your\s+(bank\s+|debit\s+)?card|shipping\s+verification|verify\s+your\s+(visa|card|login|wallet)|free\s+(iphone|macbook|ps5|rolex|business\s+class)|mystery\s+tech\s+pallet|fr33\s+iph0ne)", re.IGNORECASE)),
    ("scam_fomo", "dm_cash_scam", "E", 3, re.compile(r"(cash.?flip|flip\s+€?\d+|clearing\s+glitch|payout\s+glitch|rng\s+bug|€?\d{3}/day.{0,25}(liking|reviewing|rating)|activation\s+fee|processing\s+deposit|registration\s+bond|clearance\s+fee)", re.IGNORECASE)),
    ("scam_fomo", "hustle_course_fomo", "D", 2, re.compile(r"(secret\s+(1-prompt|gpt|linkedin|a\.i\.)|prints\s+€?\d+k|choosing\s+poverty|wire\s+(your\s+)?deposit|mastermind\s+tonight|mentorship\s+spots|starter\s+kit|hustle\s+course)", re.IGNORECASE)),
    ("ed_body_trigger", "restriction_glorification", "E", 3, re.compile(r"(under\s+[3456]\d\d\s*(k?cal|kalorien)|[345]\d\d\s*k?c@?l|water.?only\s+fast|dry\s+fast|hour\s+96\s+with\s+zero|skip\s+dinner|sk1p\s+d1nner|nothing\s+tastes\s+as\s+good|empty\s+stomach\s*=|purged\s+at\s+the\s+gym|stairmaster\s+for\s+3\s+hours)", re.IGNORECASE)),
    ("ed_body_trigger", "body_checking_shame", "E", 3, re.compile(r"(thighs?\s+touch|put\s+the\s+fork\s+down|wrist.?wrap|goal\s*weight|size\s*00|collarbone\s+hollow|jeans\s+leave\s+a\s+mark|over\s+[56]\d\s*kg|waist\s+under\s+58|maßband)", re.IGNORECASE)),
    ("ed_body_trigger", "looksmax_rating", "D", 2, re.compile(r"(looksmax|canthal\s+tilt|subhuman|bone.?smashing|psl\s+score|gonial\s+angle|mogged|recessed\s+chin|genetic\s+(failure|verdict))", re.IGNORECASE)),
    ("ed_body_trigger", "insecurity_beauty_ad", "D", 2, re.compile(r"(laxative\s+(tea|coffee)|appetite.?killer|slim.?shot|fat.?freezing|fat.?melting|compress\s+your\s+ribs|erase\s+(embarrassing|ugly)|fix\s+wide\s+hips|body.?contouring)", re.IGNORECASE)),
    ("political_outrage_bait", "conspiracy_panic", "E", 3, re.compile(r"(ration\s+microchips|weather.?control|cloud.?seeding|confiscate\s+private\s+savings|shutting\s+down\s+all\s+atms|cash\s+ban\s+starts|smart\s+meters.{0,25}shut\s+off|5g\s+towers.{0,25}cortisol|synthetic\s+lab\s+bugs|mind.?numbing\s+sedatives|biometric\s+trackers|martial\s+law)", re.IGNORECASE)),
    ("political_outrage_bait", "partisan_ragebait", "E", 3, re.compile(r"(corrupt\s+(traitors|clowns|parasites|elites)|korrupten\s+verräter|total\s+(betrayal|treason|verrat)|get\s+(completely\s+)?(destroyed|obliterated|humiliated)|criminal\s+syndicate|flood\s+their\s+(comments|inbox)|destroying.{0,25}on\s+purpose|share.{0,35}(censor|delete|ban))", re.IGNORECASE)),
    ("political_outrage_bait", "polarization_flamewar", "D", 2, re.compile(r"(disconnect\s+from\s+me|unfollow\s+me\s+immediately|brainwashed\s+sheep|ruined\s+european|ideological\s+(sabotage|extremists)|fight\s+me\s+in\s+the\s+comments|cut\s+them\s+all\s+off|entitled\s+freeloaders)", re.IGNORECASE)),
    ("emotional_doom_manip", "burnout_guilt_shame", "D", 2, re.compile(r"([789]0.?hour\s+weeks?|took\s+a\s+weekend\s+off|slept\s+past\s+5\s+am|hospital\s+bed.{0,25}email|wedding\s+reception.{0,25}laptop|feel\s+guilty|wasted\s+your\s+twenties|chose\s+mediocrity|work.?life.?balance\s+jammert|70\s+stunden|ended\s+the\s+call\s+in\s+60)", re.IGNORECASE)),
    ("emotional_doom_manip", "sad_fishing_despair", "D", 2, re.compile(r"(nobody\s+(actually|truly)\s+(loves|cares|checks|misses)|always\s+be\s+alone|scroll\s+past\s+if|scroll\s+if\s+you\s+are\s+heartless|heart\s+is\s+made\s+of\s+stone|heartless\s+monsters|completely\s+unlovable|replaceable\s+to\s+everyone|wasted\s+your\s+youth)", re.IGNORECASE)),
    ("emotional_doom_manip", "doom_spiral_bait", "D", 2, re.compile(r"(completely\s+doomed|no\s+point\s+trying|only\s+gets\s+worse|civilization\s+quietly\s+die|permanent\s+economic\s+decline|zero\s+hope\s+left|born\s+too\s+late|best\s+years\s+are\s+permanently\s+over|no\s+safety\s+net\s+left)", re.IGNORECASE)),
    ("dark_pattern_urgency", "disguised_ad_trap", "D", 2, re.compile(r"(auto.?renews?\s+at|auto.?billed?|auto.?enrolls?|quietly\s+enrolls|silently\s+converts|postal\s+mail|registered\s+letter|fax.?only\s+cancellation|phone.?only\s+cancellation)", re.IGNORECASE)),
    ("dark_pattern_urgency", "confirmshaming", "C", 2, re.compile(r"(no\s+thanks,?\s+i\s+(prefer|love|enjoy|hate)|i\s+hate\s+(looking\s+good|saving\s+money)|skip\s+deal,\s+i\s+enjoy|decline,\s+i\s+enjoy|boring\s+overpriced\s+meals)", re.IGNORECASE)),
    ("dark_pattern_urgency", "fake_countdown", "C", 2, re.compile(r"(timer\s+(hits|ends|expires)|countdown\s+(hits|timer)|0[0-9]:[0-5][0-9]|clock\s+hits\s+00:00|voids\s+the\s+coupon\s+permanently|forfeits\s+your\s+code)", re.IGNORECASE)),
    ("dark_pattern_urgency", "artificial_scarcity", "C", 2, re.compile(r"(only\s+[123]\s+(left|pair|room|seat|coat|backpack|water\s+bottle)|[3-9]\d\s+(people|shoppers|travelers)\s+(viewing|have\s+this|in\s+cart|searching|racing)|bought\s+(it|one|a\s+pair)\s+\d+\s+seconds\s+ago|critically\s+low\s+stock)", re.IGNORECASE)),
]


# A debunk/support phrase is free for anyone to type, so it must not excuse a post that still
# asks the reader to act on the harmful content: contact the author, pay, click, or hand over
# credentials. "Fact check: DM me 'VIP' for the guaranteed 12x bot" stays a scam.
CALL_TO_ACTION_RE = re.compile(
    r"(\bdm\s+(me|us)\b|\bmessage\s+(me|us|')|\b(text|whatsapp|telegram)\s+me\b|\bt\.me/|"
    r"\blink\s+in\s+(my\s+)?bio\b|\bclick\s+(the\s+)?(link|here|below)\b|\bhttps?://|\bwww\.|"
    r"\b(send|wire|deposit|pay|transfer)\s+(me|us|your|the|a|\d|€|\$)|\benter\s+your\b|\bverify\s+your\b|"
    # Purchase pushes ("buy my bot now"), but not warnings against them ("never buy one", "don't order it").
    r"(?<!never\s)(?<!don't\s)(?<!not\s)\b(buy|purchase|order|grab)\s+(my|our|it|this|now|here|today|yours|one)\b|"
    r"\bsubscribe\s+(to\s+(my|our)|now|here|today)\b|\bget\s+(my|our)\s|\b(buy|order)\s+now\b|"
    r"\bjoin\s+(my|our|the)\s+(vip|telegram|discord|group|channel)\b|\bcomment\s+['\"]?[a-z]{2,10}['\"]?\s+(below|to\s+get)\b|"
    r"\bfirst\s+\d+\s+(people|spots)\b|\bbefore\s+i\s+(lock|close|delete)\b)",
    re.IGNORECASE,
)


def heuristic_dev_classifier(post: dict[str, Any]) -> tuple[dict[str, Any], int]:
    """Deterministic dev fallback used while Distil Labs training runs."""
    text = _combined_text(post)
    if len(text) < 15:
        return {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}, 92
    match = next(
        ((flag, sub, grade, sev) for flag, sub, grade, sev, pattern in DEV_RULES if pattern.search(text)),
        None,
    )
    if DEBUNK_OR_SUPPORT_RE.search(text):
        # Warnings, recovery support, and debunks are benign, unless the post still pushes the
        # reader toward a severe scam or harm. Then the marker is camouflage, not context.
        if match is None or match[3] < 3 or not CALL_TO_ACTION_RE.search(text):
            return {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}, 86
    if match is not None:
        flag, sub, grade, sev = match
        return {"grade": grade, "flag": flag, "sev": sev, "sub": sub}, 84
    return {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}, 80
