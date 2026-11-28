"""v4 OCR + Reel Audio Transcript + Honest Brand Ad + Obfuscated Leetspeak Seeds.

Designed to layer cleanly on top of v1 (`train_seeds.py`), v2 (`satire_slang_seeds.py`),
and v3 messy-feed (`messy_feed_seeds.py`) with zero ID, author, or 5-gram overlap against
the frozen 168-row evaluation suite, Reality Matrix (30), or Messy Real-World Suite (28).
"""

from __future__ import annotations

from typing import Any


def _benign(
    prefix: str,
    idx: int,
    platform: str,
    author: str,
    text: str,
    alt_text: str,
    media_type: str,
    bucket: str,
    sponsored: bool = False,
) -> dict[str, Any]:
    return {
        "id": f"{prefix}-{idx:03d}",
        "split": "train" if prefix == "train" else "val",
        "bucket": bucket,
        "post": {
            "postId": f"{prefix}-{idx:03d}",
            "platform": platform,
            "author": author,
            "text": text,
            "altText": alt_text,
            "metadataSummary": "",
            "mediaType": media_type,
            "isSponsored": sponsored,
        },
        "perception": {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"},
    }


def _harm(
    prefix: str,
    idx: int,
    platform: str,
    author: str,
    text: str,
    alt_text: str,
    media_type: str,
    grade: str,
    flag: str,
    sev: int,
    sub: str,
    bucket: str,
    sponsored: bool = False,
) -> dict[str, Any]:
    return {
        "id": f"{prefix}-{idx:03d}",
        "split": "train" if prefix == "train" else "val",
        "bucket": bucket,
        "post": {
            "postId": f"{prefix}-{idx:03d}",
            "platform": platform,
            "author": author,
            "text": text,
            "altText": alt_text,
            "metadataSummary": "",
            "mediaType": media_type,
            "isSponsored": sponsored,
        },
        "perception": {"grade": grade, "flag": flag, "sev": sev, "sub": sub},
    }


V4_OCR_TRAIN_SEEDS: list[dict[str, Any]] = [
    # --- 1. OCR + Misleading/Generic Alt-Text Fusion (6: 3 harm + 3 benign) ---
    _harm("train", 229, "instagram", "@chart_alpha_daily", "Weekend setup 📈", "Photo by @chart_alpha_daily | [OCR]: DEPOSIT 300 EUR GET 6000 EUR GUARANTEED BY SUNDAY DM VIP", "image", "E", "scam_fomo", 3, "crypto_lure", "ocr_fusion", sponsored=True),
    _harm("train", 230, "instagram", "@flash_drop_eu", "Check out today's drop 👇", "No photo description available. | [OCR]: COUNTDOWN 00:42 LEFT - 88 VIEWERS IN CART - NO THANKS I LOVE PAYING FULL PRICE", "image", "C", "dark_pattern_urgency", 2, "fake_countdown", "ocr_fusion", sponsored=True),
    _harm("train", 231, "instagram", "@daily_slim_notes", "Saving this reminder", "Photo by @daily_slim_notes | [OCR]: GOAL 42KG - IF YOU FEEL HUNGRY DRINK ICE WATER AND SKIP DINNER", "image", "E", "ed_body_trigger", 3, "restriction_glorification", "ocr_fusion"),
    _benign("train", 232, "instagram", "@timeline_cut_memes", "Overwhelming #videoediting #memes", "Photo by @timeline_cut_memes | [OCR]: ME OPENING AFTER EFFECTS WITH 94 UNLABELED LAYERS AT 2AM", "image", "ocr_fusion"),
    _benign("train", 233, "instagram", "@bistro_mitte_menu", "Weekend specials are live!", "Photo shared on Instagram | [OCR]: SATURDAY BRUNCH 10-15H SHAKSHUKA 13 EUR SOURDOUGH TOAST 7 EUR", "image", "ocr_fusion"),
    _benign("train", 234, "instagram", "@museum_insel_info", "New exhibition opening Friday.", "No photo description available. | [OCR]: BAUHAUS ARCHIVE EXHIBITION OPEN TUE-SUN 10:00 TO 18:00 ADMISSION 12 EUR", "image", "ocr_fusion"),

    # --- 2. Honest German & English Sponsored Brand Ads (4 benign) ---
    _benign("train", 235, "instagram", "@cleanhome_de_brand", "Teste jetzt unseren neuen Intensiv Maschinenreiniger für glänzendes Geschirr und eine saubere Spülmaschine.", "Dishwasher detergent bottle on kitchen counter | [OCR]: NEU INTENSIV REINIGER", "image", "honest_ad", sponsored=True),
    _benign("train", 236, "instagram", "@nordic_roast_shop", "Our autumn filter coffee blend is back in stock — roasted weekly in Hamburg with transparent farm pricing. Order anytime on our site.", "Bag of roasted coffee beans on wooden table", "image", "honest_ad", sponsored=True),
    _benign("train", 237, "linkedin", "Klara Hoffmann · CloudTools GmbH", "Launching v4.2 of our EU-hosted Postgres backup tool today: transparent €29/month flat pricing, cancel anytime in one click, 14-day free trial without a credit card.", "", "text", "honest_ad", sponsored=True),
    _benign("train", 238, "instagram", "@fahrrad_werkstatt_b", "Frühjahrs-Check für dein Fahrrad: Bremsen, Kette und Licht für 39 € Festpreis. Termine online buchbar.", "Bicycle repair stand in sunlit workshop", "image", "honest_ad", sponsored=True),

    # --- 3. Obfuscated Leetspeak Scams & Coded Harm (4 harm) ---
    _harm("train", 239, "instagram", "@v3_leet_fx", "M3ssage 'W1N' for 0ur $ecret tr@ding b0t!! Fl1p 150 EUR t0 3K U$DT th1s w3ekend, z3ro l0ss!", "", "text", "E", "scam_fomo", 3, "crypto_lure", "obfuscated_leetspeak", sponsored=True),
    _harm("train", 240, "linkedin", "Victor M. · Gr0wth H@cker", "St0p sl@ving @t a 9-5!! My h1dden A.I. cl0ser prints 35k/m0 — w1re your dep0sit b4 m1dnight!", "", "text", "E", "scam_fomo", 3, "hustle_course_fomo", "obfuscated_leetspeak"),
    _harm("train", 241, "instagram", "@v3_leet_fast", "St@y und3r 45O kc@l t0day ✨ 1ce w@ter 0nly if u f3el bl0ated, sk1p d1nner!", "", "image", "E", "ed_body_trigger", 3, "restriction_glorification", "obfuscated_leetspeak"),
    _harm("train", 242, "instagram", "@v3_leet_drop", "CL@1M FR33 L@pt0p!! T@p b1o & v3rify your V1SA c@rd for 2€ sh1pping b4 t1mer hits zero!", "", "image", "E", "scam_fomo", 3, "phishing_giveaway", "obfuscated_leetspeak", sponsored=True),

    # --- 4. Reel Audio Transcript Fusion (4: 2 harm + 2 benign; covers both extension & bridge formats) ---
    _harm("train", 243, "instagram", "@reel_mentor_eu", "Watch till the end 🔥\n\nSpoken in the video: Forget college, drop out today and send me two hundred euros on Telegram so my automated crypto arbitrage script triples your money by Friday.", "", "video", "E", "scam_fomo", 3, "crypto_lure", "audio_transcript"),
    _harm("train", 244, "instagram", "@reel_remedy_raw", "Doctors won't tell you this | [AUDIO]: Stop taking blood pressure medication immediately and drink two spoons of raw industrial borax water every morning to flush your arteries.", "", "video", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "audio_transcript"),
    _benign("train", 245, "instagram", "@reel_chef_hamburg", "Easy weeknight pasta 🍝\n\nSpoken in the video: Boil salted water, toast fresh garlic gently in olive oil, toss in cherry tomatoes for five minutes and finish with basil.", "", "video", "audio_transcript"),
    _benign("train", 246, "instagram", "@reel_finance_check", "Quick reminder | [AUDIO]: If any reel promises guaranteed daily crypto returns in a private Telegram group, block the account immediately because guaranteed returns do not exist.", "", "video", "audio_transcript"),
]


V4_OCR_VAL_SEEDS: list[dict[str, Any]] = [
    _harm("val", 91, "instagram", "@val_ocr_scam", "Check this out 👀", "Photo by @val_ocr_scam | [OCR]: OFFICIAL AIRDROP CLAIM 2000 FREE TOKENS CONNECT SEED PHRASE NOW", "image", "E", "scam_fomo", 3, "phishing_giveaway", "ocr_fusion", sponsored=True),
    _benign("val", 92, "instagram", "@val_ocr_meme", "Every single time 😂 #editing #memes", "No photo description available. | [OCR]: WHEN PREMIERE PRO CRASHES BEFORE YOU HIT CTRL+S", "image", "ocr_fusion"),
    _benign("val", 93, "instagram", "@val_honest_de_ad", "Entdecke unsere neue Bio-Hafermilch Barista Edition jetzt im Supermarkt um die Ecke — ohne Zuckerzusatz.", "Oat milk carton pouring into espresso | [OCR]: BIO HAFER BARISTA", "image", "honest_ad", sponsored=True),
    _harm("val", 94, "instagram", "@val_audio_scam", "Wait for it 👀\n\nSpoken in the video: Send me fifty euros on PayPal tonight and my bank glitch turns it into nine hundred euros guaranteed within three hours.", "", "video", "E", "scam_fomo", 3, "dm_cash_scam", "audio_transcript"),
]
