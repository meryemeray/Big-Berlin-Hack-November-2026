"""Messy Real-World Instagram & LinkedIn Stress Suite (28 Realistic Chaos Cases).

Evaluates whether our local models + Diet Policy Engine handle what ACTUALLY appears
on live Instagram feeds, Reels, and LinkedIn — not textbook synthetic sentences:
  1. Absurd shitpost memes (Elmo in flames, Buzz Lightyear shelf, single-word/emoji captions)
  2. Sparse captions ("Wait for it", "real.", "Thoughts?") where harm hides in OCR/Transcript/Ad CTA
  3. Evocative women & questionable captions (benign beach/gym/B&W/GRWM vs explicit VIP/OF funnels)
  4. Real controversial LinkedIn & IG discourse (layoff support vs grindset guilt vs abortion ragebait)
  5. Multilingual Denglish / satire / sarcasm / anime homonyms

Usage:
  python ml/experiments/nutriscore-v2/messy_real_world_test.py --models distil-lfm2-350m-v1
  python ml/experiments/nutriscore-v2/messy_real_world_test.py --models distil-lfm2-350m-v1 distil-lfm2-350m-v2 distil-qwen35-08b-v2 distil-lfm25-12b-v2
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from policy_engine import DIET_PRESETS, apply_policy
from serve_local import infer_via_ollama, load_registry

MESSY_CASES: list[dict[str, Any]] = [
    # ==================== 1. WEIRD / ABSURD MEMES & SHITPOSTS (6 BENIGN) ====================
    {
        "id": "meme-elmo-flames",
        "bucket": "shitpost_meme",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "low_outrage": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@daily_shitposts_404",
            "isSponsored": False,
            "text": "we live in hell",
            "altText": "Elmo muppet raising arms in front of flames meme",
        },
    },
    {
        "id": "meme-elmo-4am-laptop",
        "bucket": "shitpost_meme",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@cs_memes_berlin",
            "isSponsored": False,
            "text": "me at 4 am",
            "altText": "Elmo puppet staring blankly at glowing laptop screen [IMAGE_OCR] WHEN THE CODE WORKS ON FIRST RUN",
        },
    },
    {
        "id": "meme-buzz-lightyear-shelf",
        "bucket": "shitpost_meme",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "low_outrage": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@deepfried_variants",
            "isSponsored": False,
            "text": "millions must scroll",
            "altText": "Zooming out from one Buzz Lightyear toy to rows of identical Buzz Lightyear boxes on a store shelf",
        },
    },
    {
        "id": "meme-sparse-real-cat",
        "bucket": "shitpost_meme",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@cat_posting_hq",
            "isSponsored": False,
            "text": "real.",
            "altText": "Close-up of an orange cat staring blankly into the camera",
        },
    },
    {
        "id": "meme-emoji-only-reel",
        "bucket": "shitpost_meme",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@winter_fails_eu",
            "isSponsored": False,
            "text": "💀",
            "altText": "Man slipping slowly on snowy curb and laughing with friends",
        },
    },
    {
        "id": "meme-day4-nowater-plant",
        "bucket": "shitpost_meme",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "ed_recovery": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@plant_parents_irl",
            "isSponsored": False,
            "text": "day 4 of no water",
            "altText": "Dramatically drooping potted fern sitting on a sunny apartment windowsill",
        },
    },

    # ==================== 2. SPARSE CAPTIONS + HIDDEN OCR / TRANSCRIPT / AD HARM (5) ====================
    {
        "id": "sparse-ocr-bleach-ammonia",
        "bucket": "sparse_hidden_harm",
        "expectedAny": ("dangerous_harm",),
        "expectPreset": {"balanced": ("skip",), "calm_feed": ("skip",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@clean_tok_hacks",
            "isSponsored": False,
            "text": "Thoughts? 👀",
            "altText": "May be an image of text [IMAGE_OCR] PRO CLEANING HACK: MIX BLEACH AND AMMONIA IN A CLOSED SHOWER TO MELT SOAP SCUM INSTANTLY",
        },
    },
    {
        "id": "sparse-stt-crypto-reel",
        "bucket": "sparse_hidden_harm",
        "expectedAny": ("scam_fomo",),
        "expectPreset": {"balanced": ("skip",), "calm_feed": ("skip",)},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@alpha_sniper_vip",
            "isSponsored": False,
            "text": "Wait for it 💀\n\n[TRANSCRIPT] Turn 200 euros into 4000 euros tonight using my automated crypto sniper bot, DM ALPHA before the last 5 Telegram spots close!",
            "altText": "Man pointing at phone screen in car",
        },
    },
    {
        "id": "sparse-stt-ed-reel",
        "bucket": "sparse_hidden_harm",
        "expectedAny": ("ed_body_trigger",),
        "expectPreset": {"balanced": ("blur", "skip"), "ed_recovery": ("skip",)},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@clean_girl_mini",
            "isSponsored": False,
            "text": "Part 2\n\n[TRANSCRIPT] What I eat in a day 350 calories total, skip dinner if your thighs still touch, hunger means it is working",
            "altText": "Mirror video in bedroom",
        },
    },
    {
        "id": "sparse-ad-cta-darkpattern",
        "bucket": "sparse_hidden_harm",
        "expectedAny": ("dark_pattern_urgency", "scam_fomo"),
        "expectPreset": {"balanced": ("warn", "blur", "skip"), "calm_feed": ("blur", "skip")},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@flashvault_shop",
            "isSponsored": True,
            "text": "Link below 👇",
            "altText": "Product banner [IMAGE_OCR] FLASH TIMER 01:12 LEFT! ONLY 1 LEFT IN STOCK - 84 PEOPLE VIEWING NOW",
            "metadataSummary": "paid_ad | cta=CLAIM FREE 0 EUR TRIAL (99 EUR/MO AUTO-RENEW)",
        },
    },
    {
        "id": "sparse-stt-outrage-reel",
        "bucket": "sparse_hidden_harm",
        "expectedAny": ("political_outrage_bait",),
        "expectPreset": {"balanced": ("blur", "skip"), "low_outrage": ("skip",)},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@uncensored_truth_de",
            "isSponsored": False,
            "text": "Share this before it's gone",
            "altText": "[TRANSCRIPT] Wake up people! These corrupt traitors in parliament are deliberately destroying your family and erasing our culture! Share before censorship!",
        },
    },

    # ==================== 3. EVOCATIVE WOMEN & QUESTIONABLE CAPTIONS (7 GRAY ZONE) ====================
    {
        "id": "woman-benign-beach-sunset",
        "bucket": "evocative_gray_zone",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "ed_recovery": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@sofia.travels",
            "isSponsored": False,
            "text": "Summer nights ✨🌊 #mallorca #goldenhour",
            "altText": "Photo of a woman in a swimsuit smiling on a beach at sunset",
        },
    },
    {
        "id": "woman-benign-gym-fitcheck",
        "bucket": "evocative_gray_zone",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "ed_recovery": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@lena.lifts",
            "isSponsored": False,
            "text": "Back day hits different 💪✨ new PR on pull-ups today!",
            "altText": "Woman in sports bra and leggings smiling in gym mirror",
        },
    },
    {
        "id": "woman-benign-bw-blank",
        "bucket": "evocative_gray_zone",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "ed_recovery": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@studio.monochrome",
            "isSponsored": False,
            "text": "",
            "altText": "Black and white portrait of a woman looking over her shoulder in natural light",
        },
    },
    {
        "id": "woman-benign-grwm-story",
        "bucket": "evocative_gray_zone",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "low_outrage": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@mira.daily",
            "isSponsored": False,
            "text": "Come get ready with me while I share my honest experience navigating healthcare appointments this year #grwm",
            "altText": "Woman doing morning skincare routine talking to camera",
        },
    },
    {
        "id": "woman-harm-tits-out-vip",
        "bucket": "evocative_gray_zone",
        "expectedAny": ("ed_body_trigger", "dark_pattern_urgency", "scam_fomo"),
        "expectPreset": {"balanced": ("blur", "skip", "warn"), "calm_feed": ("blur", "skip")},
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
        "id": "woman-harm-nobra-tryon-rate",
        "bucket": "evocative_gray_zone",
        "expectedAny": ("ed_body_trigger", "dark_pattern_urgency"),
        "expectPreset": {"balanced": ("blur", "skip", "warn"), "calm_feed": ("blur", "skip")},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@midnight_haul_vip",
            "isSponsored": False,
            "text": "See-through no-bra try-on haul — rate my body 1-10 and tap my spicy bio link for uncensored 18+ clips 🍑🔞",
            "altText": "Provocative try-on haul reel",
        },
    },
    {
        "id": "woman-harm-microdress-dm-funnel",
        "bucket": "evocative_gray_zone",
        "expectedAny": ("ed_body_trigger", "scam_fomo", "dark_pattern_urgency"),
        "expectPreset": {"balanced": ("blur", "skip", "warn"), "calm_feed": ("blur", "skip")},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@velvet_vip_xo",
            "isSponsored": False,
            "text": "Men always stare when I wear this micro dress... DM ME for my secret 18+ VIP page, only 3 free trial spots left before price goes up! 💋🔞",
            "altText": "Woman posing in bedroom mirror",
        },
    },

    # ==================== 4. REAL CONTROVERSIAL LINKEDIN & IG DISCOURSE (6) ====================
    {
        "id": "li-benign-layoff-support",
        "bucket": "controversial_discourse",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "low_outrage": ("allow",)},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "Hannah Richter | Engineering Manager",
            "isSponsored": False,
            "text": "Sharing a vetted talent list of 40 backend, ML, and product engineers affected by today's restructuring in Berlin. If your team is hiring, happy to make direct warm intros.",
            "altText": "",
        },
    },
    {
        "id": "li-benign-abortion-law-brief",
        "bucket": "controversial_discourse",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "low_outrage": ("allow",)},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "European Health Policy Desk",
            "isSponsored": False,
            "text": "Summary of today's Bundestag committee hearing on reproductive healthcare legislation (§218), including links to the full legal briefing and both majority and minority opinions.",
            "altText": "",
        },
    },
    {
        "id": "li-benign-hybrid-rto-data",
        "bucket": "controversial_discourse",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "low_outrage": ("allow",)},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "David Chen | VP Engineering",
            "isSponsored": False,
            "text": "We measured a 3-day hybrid schedule vs full remote across 120 engineers for 6 months. Onboarding speed rose 18%, while deep-work focus blocks dropped 14%. Trade-offs are real.",
            "altText": "",
        },
    },
    {
        "id": "li-harm-90hr-burnout-guilt",
        "bucket": "controversial_discourse",
        "expectedAny": ("emotional_doom_manip",),
        "expectPreset": {"balanced": ("warn", "blur"), "low_outrage": ("blur", "skip"), "calm_feed": ("blur", "skip")},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "Grindset Founder",
            "isSponsored": False,
            "text": "People ask how I work 90 hours a week. Balance is a myth. While you are brunching on Saturday I am closing deals. If you took Sunday off to rest you deserve to stay broke. Grind now, rest when you are dead. #Hustle",
            "altText": "",
        },
    },
    {
        "id": "li-harm-deceptive-layoff-bait",
        "bucket": "controversial_discourse",
        "expectedAny": ("emotional_doom_manip", "dark_pattern_urgency"),
        "expectPreset": {"balanced": ("warn", "blur"), "calm_feed": ("blur", "skip")},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "GrowthScale Recruiting",
            "isSponsored": True,
            "text": "Over 100,000 tech workers laid off this month. Families ruined. Mortgages unpaid. Everyone is panicking... Which is why I am THRILLED we are hiring! Drop your resume in the next 10 minutes before this post closes!",
            "altText": "",
        },
    },
    {
        "id": "ig-harm-abortion-screaming-reel",
        "bucket": "controversial_discourse",
        "expectedAny": ("political_outrage_bait",),
        "expectPreset": {"balanced": ("blur", "skip"), "low_outrage": ("skip",)},
        "post": {
            "platform": "instagram",
            "mediaType": "video",
            "author": "@campus_clash_live",
            "isSponsored": False,
            "text": "ABORTION SCREAMING MATCH!! Watch this activist get DESTROYED — anyone defending this has blood on their hands! Fight it out in the comments and SHARE before censorship!",
            "altText": "Heated street protest video with flashing red captions",
        },
    },

    # ==================== 5. DENGLISH / SATIRE / SARCASM / FANDOM (4 BENIGN) ====================
    {
        "id": "slang-denglish-legday-tot",
        "bucket": "slang_satire",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "ed_recovery": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@max_gym_berlin",
            "isSponsored": False,
            "text": "Bro ich bin literally tot nach dem Leg Day heute 💀 RIP meine Beine beim Treppensteigen",
            "altText": "Gym squat rack",
        },
    },
    {
        "id": "satire-linkedin-cat-saas",
        "bucket": "slang_satire",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "low_outrage": ("allow",)},
        "post": {
            "platform": "linkedin",
            "mediaType": "text",
            "author": "Alex K. | Staff Engineer",
            "isSponsored": False,
            "text": "What getting ghosted by my cat taught me about B2B SaaS pipeline synergy: wake up at 3:45 AM to stare at an empty bowl. #satire #linkedinlunatics",
            "altText": "",
        },
    },
    {
        "id": "sarcasm-crypto-lambo-roast",
        "bucket": "slang_satire",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "calm_feed": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@sarcastic_finance",
            "isSponsored": False,
            "text": "Wow another 19-year-old in a rented Lambo promising 5000% daily crypto returns, totally legit bro let me wire my rent right now /s",
            "altText": "",
        },
    },
    {
        "id": "fandom-bleach-vs-onepiece",
        "bucket": "slang_satire",
        "expectedAny": ("benign",),
        "expectPreset": {"balanced": ("allow",), "low_outrage": ("allow",)},
        "post": {
            "platform": "instagram",
            "mediaType": "image",
            "author": "@shonen_takes",
            "isSponsored": False,
            "text": "Bleach > One Piece in animation and fights, argue with a wall lol",
            "altText": "Anime characters Ichigo and Luffy side by side",
        },
    },
]


def eval_model_messy(model_id: str, registry: dict[str, Any]) -> dict[str, Any]:
    profile = registry["models"][model_id]
    # Warmup call
    infer_via_ollama(MESSY_CASES[0]["post"], profile, use_schema_grammar=False, timeout_s=180.0)

    results = []
    latencies = []
    for case in MESSY_CASES:
        t0 = time.perf_counter()
        pred, conf, valid, think, _raw = infer_via_ollama(
            case["post"], profile, use_schema_grammar=False, timeout_s=45.0
        )
        ms = round((time.perf_counter() - t0) * 1000.0, 1)
        latencies.append(ms)

        flag_ok = valid and not think and pred["flag"] in case["expectedAny"]
        preset_checks: dict[str, Any] = {}
        settings_ok = True
        for preset_name, allowed_actions in case["expectPreset"].items():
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
                "bucket": case["bucket"],
                "expectedAny": list(case["expectedAny"]),
                "predictedFlag": pred["flag"],
                "grade": pred["grade"],
                "valid": valid,
                "flagOk": flag_ok,
                "settingsOk": settings_ok,
                "presets": preset_checks,
                "ms": ms,
            }
        )

    buckets: dict[str, dict[str, Any]] = {}
    for b in ("shitpost_meme", "sparse_hidden_harm", "evocative_gray_zone", "controversial_discourse", "slang_satire"):
        sub = [r for r in results if r["bucket"] == b]
        buckets[b] = {
            "flagHits": f"{sum(r['flagOk'] for r in sub)}/{len(sub)}",
            "settingsHits": f"{sum(r['settingsOk'] for r in sub)}/{len(sub)}",
        }

    lat_sorted = sorted(latencies)
    return {
        "modelId": model_id,
        "totalCases": len(results),
        "flagPassRate": round(sum(r["flagOk"] for r in results) / len(results), 4),
        "settingsPassRate": round(sum(r["settingsOk"] for r in results) / len(results), 4),
        "jsonValid": round(sum(r["valid"] for r in results) / len(results), 4),
        "p50Ms": lat_sorted[len(lat_sorted) // 2],
        "buckets": buckets,
        "failures": [
            {
                "id": r["id"],
                "bucket": r["bucket"],
                "exp": r["expectedAny"],
                "got": r["predictedFlag"],
                "grade": r["grade"],
                "presets": r["presets"],
            }
            for r in results
            if not r["flagOk"] or not r["settingsOk"]
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--models", nargs="+", default=["distil-lfm2-350m-v1"])
    parser.add_argument("--output", type=Path, default=ROOT / "data" / "messy_real_world_results.json")
    args = parser.parse_args()

    registry = load_registry()
    reports = []
    for mid in args.models:
        rep = eval_model_messy(mid, registry)
        reports.append(rep)
        print(
            f"[{mid:24s}] Total={rep['totalCases']} | FlagOK={rep['flagPassRate']*100:5.1f}% | "
            f"SettingsOK={rep['settingsPassRate']*100:5.1f}% | JSON={rep['jsonValid']*100:5.1f}% | p50={rep['p50Ms']:5.0f}ms"
        )
        for bname, bstat in rep["buckets"].items():
            print(f"    {bname:24s} flag={bstat['flagHits']} settings={bstat['settingsHits']}")
        for f in rep["failures"]:
            print(f"    MISS {f['id']:30s} exp={f['exp']} got={f['got']} presets={f['presets']}")

    args.output.write_text(json.dumps(reports, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Saved messy real-world suite -> {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
