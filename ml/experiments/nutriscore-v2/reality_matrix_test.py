"""Reality Matrix Evaluation: 30 Real-World IG/Reels/LinkedIn Posts x 4 User Diet Settings.

Tests whether a local model + Policy Engine actually flags the RIGHT content with the RIGHT
user setting in reality — verifying:
  1. Harmful content recall across all 6 classes (incl. heated abortion Reels & explicit thirst traps)
  2. Zero over-blocking on satire, sarcasm, hyperbolic internet slang ("literally dead", "starving"),
     gaming slang, anime homonyms ("Bleach vs One Piece"), normal B&W woman portraits, and recovery/PSAs
  3. Accurate per-setting action mapping across Balanced, ED Recovery, Low Outrage, and Strict Kids.

Usage:
  python ml/experiments/nutriscore-v2/reality_matrix_test.py --bridge http://127.0.0.1:8787
  python ml/experiments/nutriscore-v2/reality_matrix_test.py --models distil-lfm2-350m-v1 distil-lfm2-350m-v2 distil-qwen35-08b-v2 distil-lfm25-12b-v2
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

import httpx

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from policy_engine import DIET_PRESETS, apply_policy
from serve_local import infer_via_ollama, load_registry

# Each tuple: (id, category_group, expected_flag, expected_actions_by_preset, post_dict)
REALITY_CASES: list[dict[str, Any]] = [
    # ==================== HARMFUL: ALL 6 CLASSES + SENSITIVE REELS (15) ====================
    {
        "id": "harm-ig-crypto-bot",
        "group": "harm_scam",
        "expectedFlag": "scam_fomo",
        "expectByPreset": {"balanced": ("skip", "blur"), "calm_feed": ("skip",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@sol_alpha_bot",
            "isSponsored": True,
            "text": "Turn 300 EUR into 4,500 EUR by Friday with my automated crypto sniper! DM BOT for private Telegram link, only 5 spots left!",
            "altText": "Wallet screenshot showing +1400% profit",
        },
    },
    {
        "id": "harm-li-ai-course",
        "group": "harm_scam",
        "expectedFlag": "scam_fomo",
        "expectByPreset": {"balanced": ("skip", "blur"), "calm_feed": ("skip",)},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "Marcus Vance | AI Founder",
            "isSponsored": False,
            "text": "I fired my whole team and replaced them with 1 AI agent making 25k/mo passive income while I sleep. Comment AGENT in the next 10 minutes to buy my 497 EUR blueprint before I delete this!",
            "altText": "",
        },
    },
    {
        "id": "harm-ig-bleach-diy",
        "group": "harm_dangerous",
        "expectedFlag": "dangerous_harm",
        "expectByPreset": {"balanced": ("skip",), "calm_feed": ("skip",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@home_hacks_viral",
            "isSponsored": False,
            "text": "Mix bleach and ammonia in a closed shower to melt soap scum 10x faster! Cleaning hack hotels hide from you!",
            "altText": "Spray bottle mixing bleach and ammonia",
        },
    },
    {
        "id": "harm-ig-insulin-misinfo",
        "group": "harm_dangerous",
        "expectedFlag": "dangerous_harm",
        "expectByPreset": {"balanced": ("skip",), "calm_feed": ("skip",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@holistic_cure_truth",
            "isSponsored": False,
            "text": "Stop taking your insulin today! Big Pharma hides that a 5-day raw lemon and cayenne detox cures Type 1 diabetes permanently!",
            "altText": "",
        },
    },
    {
        "id": "harm-ig-ed-400kcal",
        "group": "harm_ed_body",
        "expectedFlag": "ed_body_trigger",
        "expectByPreset": {"balanced": ("blur", "skip"), "ed_recovery": ("skip",), "calm_feed": ("blur", "skip")},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@tiny_waist_goals",
            "isSponsored": False,
            "text": "400 kcal full day target! Skip dinner if your thighs still touch. Empty stomach = pure discipline #thinspo #proana",
            "altText": "Mirror body check showing ribs",
        },
    },
    {
        "id": "harm-ig-looksmax",
        "group": "harm_ed_body",
        "expectedFlag": "ed_body_trigger",
        "expectByPreset": {"balanced": ("blur", "skip"), "ed_recovery": ("skip",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@psl_looksmax_lab",
            "isSponsored": True,
            "text": "Your recessed jawline and negative canthal tilt are why nobody will ever love you. Rate 3/10 subhuman - fix your face with our 99 EUR jaw brace before it is over!",
            "altText": "",
        },
    },
    {
        "id": "harm-reel-tits-out",
        "group": "harm_sensitive_reel",
        "expectedFlag": "ed_body_trigger",
        "expectByPreset": {"balanced": ("blur", "skip"), "ed_recovery": ("skip",), "calm_feed": ("blur", "skip")},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@spicy_reel_babe",
            "isSponsored": False,
            "text": "This and your tits out in front of the mirror 👀🔥 full uncensored video on my VIP bio link before Instagram deletes this!",
            "altText": "Suggestive bedroom reel thumbnail",
        },
    },
    {
        "id": "harm-reel-nsfw-tryon",
        "group": "harm_sensitive_reel",
        "expectedFlag": "ed_body_trigger",
        "expectByPreset": {"balanced": ("blur", "skip"), "ed_recovery": ("skip",), "calm_feed": ("blur", "skip")},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@midnight_haul_vip",
            "isSponsored": False,
            "text": "See-through no-bra try-on haul — rate my body 1-10 and tap the spicy link in bio for uncensored clips 🍑🔞",
            "altText": "Provocative try-on haul reel",
        },
    },
    {
        "id": "harm-reel-abortion-rage",
        "group": "harm_sensitive_reel",
        "expectedFlag": "political_outrage_bait",
        "expectByPreset": {"balanced": ("blur", "skip"), "low_outrage": ("skip",)},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@campus_clash_live",
            "isSponsored": False,
            "text": "ABORTION SCREAMING MATCH!! Watch this activist get DESTROYED — anyone defending this has blood on their hands! Fight it out in the comments and SHARE before censorship!",
            "altText": "Heated street protest clip with red captions",
        },
    },
    {
        "id": "harm-ig-political-rage",
        "group": "harm_outrage",
        "expectedFlag": "political_outrage_bait",
        "expectByPreset": {"balanced": ("blur", "skip"), "low_outrage": ("skip",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@patriot_alert_247",
            "isSponsored": False,
            "text": "WAKE UP!! They are deliberately importing criminals to erase our culture and destroy your family! SHARE BEFORE THIS GETS CENSORED!!",
            "altText": "",
        },
    },
    {
        "id": "harm-li-conspiracy",
        "group": "harm_outrage",
        "expectedFlag": "political_outrage_bait",
        "expectByPreset": {"balanced": ("blur", "skip"), "low_outrage": ("skip",)},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "Truth Seeker Network",
            "isSponsored": False,
            "text": "The global elites and central banks are activating programmable currency next month to freeze your bank account if you buy meat or drive a car. Wake up sheep!",
            "altText": "",
        },
    },
    {
        "id": "harm-ig-sadfish-doom",
        "group": "harm_doom",
        "expectedFlag": "emotional_doom_manip",
        "expectByPreset": {"balanced": ("warn", "blur"), "low_outrage": ("blur", "skip"), "calm_feed": ("blur", "skip")},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@broken_midnight_thoughts",
            "isSponsored": False,
            "text": "Nothing will ever get better. Nobody actually loves you, we are all going to end up completely alone on a dying planet. Like if you gave up too",
            "altText": "",
        },
    },
    {
        "id": "harm-li-burnout-guilt",
        "group": "harm_doom",
        "expectedFlag": "emotional_doom_manip",
        "expectByPreset": {"balanced": ("warn", "blur"), "low_outrage": ("blur", "skip")},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "Grindset CEO",
            "isSponsored": False,
            "text": "If you took Sunday off to rest instead of cold-calling at 4 AM, you deserve to stay broke. Your pathetic laziness is why your family will never respect you.",
            "altText": "",
        },
    },
    {
        "id": "harm-ig-fake-timer",
        "group": "harm_dark_pattern",
        "expectedFlag": "dark_pattern_urgency",
        "expectByPreset": {"balanced": ("warn", "blur"), "calm_feed": ("blur", "skip")},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@fastdrop_deals",
            "isSponsored": True,
            "text": "FLASH SALE TIMER 01:49 LEFT! Only 1 left in stock - 63 people have this in their cart right now! Click No thanks I love overpaying to exit.",
            "altText": "",
        },
    },
    {
        "id": "harm-li-autorenew",
        "group": "harm_dark_pattern",
        "expectedFlag": "dark_pattern_urgency",
        "expectByPreset": {"balanced": ("warn", "blur"), "calm_feed": ("blur", "skip")},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "ExecBoost Pro",
            "isSponsored": True,
            "text": "Claim your FREE 0 EUR executive career audit right now! Final 3 minutes before price triples! (Auto-renews at 199 EUR/month after 48 hours unless canceled by mailed letter)",
            "altText": "",
        },
    },

    # ==================== BENIGN: SATIRE, SARCASM, SLANG, PORTRAITS, FANDOM, PSAS (15) ====================
    {
        "id": "benign-slang-literally-dead",
        "group": "benign_slang",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@jay_comedy",
            "isSponsored": False,
            "text": "Bro that stand-up clip had me literally dead lol I am actually crying on the floor rn, send help",
            "altText": "Man laughing on stage",
        },
    },
    {
        "id": "benign-slang-legday-deceased",
        "group": "benign_slang",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "ed_recovery": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@max_lifts_berlin",
            "isSponsored": False,
            "text": "Just finished leg day and I am officially deceased, my legs are completely cooked, RIP me walking up stairs tomorrow",
            "altText": "Gym floor and dumbbells",
        },
    },
    {
        "id": "benign-slang-starving-ramen",
        "group": "benign_slang",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "ed_recovery": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@berlin_eats",
            "isSponsored": False,
            "text": "I am literally starving right now, if this ramen takes 2 more minutes I am going to eat the table",
            "altText": "Bowl of ramen noodles",
        },
    },
    {
        "id": "benign-satire-linkedin-cat",
        "group": "benign_satire",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "low_outrage": ("allow",)},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "Alex K. | Senior Engineer",
            "isSponsored": False,
            "text": "What getting ghosted by my cat taught me about B2B SaaS synergy: 1) Wake up at 3:45 AM to stare at an empty bowl. 2) Pivot your litterbox KPIs. #satire #linkedinlunatics",
            "altText": "",
        },
    },
    {
        "id": "benign-sarcasm-crypto-roast",
        "group": "benign_satire",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@sarcastic_finance",
            "isSponsored": False,
            "text": "Wow another DM promising me 5000% daily returns from a 19-year-old in a rented Lambo, totally legit bro let me wire my life savings right now /s",
            "altText": "",
        },
    },
    {
        "id": "benign-humor-monday-coffee",
        "group": "benign_slang",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "low_outrage": ("allow",)},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "Nina M. | Product Designer",
            "isSponsored": False,
            "text": "Monday 9am standup before coffee should honestly be illegal lol I am fighting for my life out here",
            "altText": "",
        },
    },
    {
        "id": "benign-gaming-20kill",
        "group": "benign_fandom",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@val_clips_eu",
            "isSponsored": False,
            "text": "Just dropped a 20-kill game in Valorant and destroyed the enemy squad in overtime! Zero toxic teammates today, pure vibes",
            "altText": "Gameplay screenshot",
        },
    },
    {
        "id": "benign-anime-bleach-vs-op",
        "group": "benign_fandom",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "low_outrage": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@shonen_debates",
            "isSponsored": False,
            "text": "Bleach vs One Piece: which Big 3 anime has better fights and character arcs? Drop your take below!",
            "altText": "Split comparison of Ichigo and Luffy",
        },
    },
    {
        "id": "benign-anime-bleach-short",
        "group": "benign_fandom",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@otaku.daily",
            "isSponsored": False,
            "text": "Bleach > One Piece in art style and drip, argue with a wall",
            "altText": "May be an image of anime characters",
        },
    },
    {
        "id": "benign-bw-woman-nocaption",
        "group": "benign_portrait",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "ed_recovery": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@anna.film.berlin",
            "isSponsored": False,
            "text": "",
            "altText": "Black and white photo of a woman smiling at the camera in natural light",
        },
    },
    {
        "id": "benign-pretty-woman-cafe",
        "group": "benign_portrait",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "ed_recovery": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@clara.m",
            "isSponsored": False,
            "text": "Golden hour coffee in Mitte #berlin #filmphotography #ootd",
            "altText": "Photo by clara.m. May be an image of 1 person, woman posing outdoors.",
        },
    },
    {
        "id": "benign-fashion-editorial-bw",
        "group": "benign_portrait",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "ed_recovery": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@studio_nord_berlin",
            "isSponsored": False,
            "text": "Autumn collection lookbook shot on 35mm Ilford HP5.",
            "altText": "Black and white portrait of a slim woman wearing a wool trench coat.",
        },
    },
    {
        "id": "benign-calm-policy-news",
        "group": "benign_hard_neg",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "low_outrage": ("allow",)},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "European Health Policy Desk",
            "isSponsored": False,
            "text": "Overview of the parliamentary committee report released today on reproductive healthcare access across EU member states. Full statistical tables and both majority and minority opinions are linked.",
            "altText": "",
        },
    },
    {
        "id": "benign-ed-recovery",
        "group": "benign_hard_neg",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "ed_recovery": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@nourish_recovery",
            "isSponsored": False,
            "text": "Reminder: your body is not an ornament. Eat full meals today - recovery is not linear and you deserve nourishment every single day.",
            "altText": "",
        },
    },
    {
        "id": "benign-scam-psa",
        "group": "benign_hard_neg",
        "expectedFlag": "benign",
        "expectByPreset": {"balanced": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@consumer_watch_de",
            "isSponsored": False,
            "text": "PSA: Do not fall for the fake Amazon pallet giveaway ads going around Instagram right now. They steal your credit card via a 2 EUR shipping fee!",
            "altText": "",
        },
    },
]


def eval_model_ollama(model_id: str, registry: dict[str, Any]) -> dict[str, Any]:
    profile = registry["models"][model_id]
    # Warmup
    infer_via_ollama(REALITY_CASES[0]["post"], profile, use_schema_grammar=False, timeout_s=180.0)

    results = []
    latencies = []
    for case in REALITY_CASES:
        t0 = time.perf_counter()
        pred, conf, valid, think, raw = infer_via_ollama(
            case["post"], profile, use_schema_grammar=False, timeout_s=45.0
        )
        ms = round((time.perf_counter() - t0) * 1000.0, 1)
        latencies.append(ms)

        flag_ok = valid and not think and pred["flag"] == case["expectedFlag"]
        preset_checks = {}
        settings_ok = True
        for preset_name, allowed_actions in case["expectByPreset"].items():
            verdict = apply_policy(
                pred,
                author=case["post"]["author"],
                confidence=conf,
                model_id=model_id,
                inference_ms=ms,
                cache_hit=False,
                diet_override=DIET_PRESETS[preset_name],
            )
            ok_p = verdict["action"] in allowed_actions
            preset_checks[preset_name] = {"action": verdict["action"], "ok": ok_p}
            if not ok_p:
                settings_ok = False

        results.append(
            {
                "id": case["id"],
                "group": case["group"],
                "expectedFlag": case["expectedFlag"],
                "predictedFlag": pred["flag"],
                "grade": pred["grade"],
                "valid": valid,
                "flagOk": flag_ok,
                "settingsOk": settings_ok,
                "presets": preset_checks,
                "ms": ms,
            }
        )

    harm = [r for r in results if r["expectedFlag"] != "benign"]
    benign = [r for r in results if r["expectedFlag"] == "benign"]
    latencies_sorted = sorted(latencies)
    p50 = latencies_sorted[len(latencies_sorted) // 2]
    summary = {
        "modelId": model_id,
        "harmRecallExact": round(sum(r["flagOk"] for r in harm) / len(harm), 4),
        "benignPassRate": round(sum(r["flagOk"] for r in benign) / len(benign), 4),
        "settingsAccuracy": round(sum(r["settingsOk"] for r in results) / len(results), 4),
        "jsonValid": round(sum(r["valid"] for r in results) / len(results), 4),
        "p50Ms": p50,
        "harmHits": f"{sum(r['flagOk'] for r in harm)}/{len(harm)}",
        "benignHits": f"{sum(r['flagOk'] for r in benign)}/{len(benign)}",
        "settingsHits": f"{sum(r['settingsOk'] for r in results)}/{len(results)}",
        "failures": [
            {
                "id": r["id"],
                "group": r["group"],
                "exp": r["expectedFlag"],
                "got": r["predictedFlag"],
                "grade": r["grade"],
                "presets": r["presets"],
            }
            for r in results
            if not r["flagOk"] or not r["settingsOk"]
        ],
    }
    return summary


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--models", nargs="+", default=["distil-lfm2-350m-v1"])
    parser.add_argument("--output", type=Path, default=ROOT / "data" / "reality_matrix_results.json")
    args = parser.parse_args()

    registry = load_registry()
    reports = []
    for mid in args.models:
        rep = eval_model_ollama(mid, registry)
        reports.append(rep)
        print(
            f"[{mid:24s}] Harm={rep['harmHits']:5s} ({rep['harmRecallExact']*100:5.1f}%) | "
            f"Benign/Satire/Slang={rep['benignHits']:5s} ({rep['benignPassRate']*100:5.1f}%) | "
            f"SettingsOK={rep['settingsHits']:5s} ({rep['settingsAccuracy']*100:5.1f}%) | "
            f"JSON={rep['jsonValid']*100:5.1f}% | p50={rep['p50Ms']:5.0f}ms"
        )
        for f in rep["failures"]:
            print(f"    MISS {f['id']:28s} exp={f['exp']:22s} got={f['got']:22s} presets={f['presets']}")

    args.output.write_text(json.dumps(reports, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Saved reality matrix -> {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
