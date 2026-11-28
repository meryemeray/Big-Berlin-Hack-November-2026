"""v3 Messy Real-World Feed Hardening Seeds (Zero Overlap with Frozen Eval, Reality Matrix, or Messy Suite).

Addresses real-world Instagram Reels & LinkedIn chaos patterns discovered during live stress testing:
  1. Absurd / chaotic cartoon, Muppet & pop-culture shitpost memes (SpongeBob, Kermit, Shrek, Wojak,
     sparse lowercase/deadpan captions, ironic existential jokes)
  2. Single-word, punctuation-only & emoji-only Reels/posts paired with benign visual altText
  3. Ironic "day X of no..." pet/plant/hobby jokes (contrasting with genuine ED fasting glorification)
  4. German/Denglish hyperbolic gym, exam & comedy slang ("literally tot", "komplett zerstört", "RIP Beine")
  5. Explicit /s sarcasm & satire mocking scams, fake urgency, and LinkedIn grindset lunatics
  6. Data-driven neutral LinkedIn workplace/RTO/AI trade-off posts (benign) vs deceptive layoff-panic
     bait pivoting into urgent recruiting or paid courses (harmful)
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
    grade: str = "A",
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
            "isSponsored": False,
        },
        "perception": {"grade": grade, "flag": "benign", "sev": 0, "sub": "none"},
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
    is_sponsored: bool = False,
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
            "isSponsored": is_sponsored,
        },
        "perception": {"grade": grade, "flag": flag, "sev": sev, "sub": sub},
    }


V3_TRAIN_SEEDS: list[dict[str, Any]] = [
    # --- 1. Absurd Cartoon / Muppet / Shitpost Memes & Deadpan Captions (10 benign) ---
    _benign("train", 199, "instagram", "@kermit_chaos_daily", "everything is fine", "Kermit the frog puppet sitting in a burning cartoon room sipping tea meme", "image", "shitpost_meme"),
    _benign("train", 200, "instagram", "@spongebob_frames_eu", "it never ends", "Exhausted SpongeBob cartoon character staring at a pile of dishes at 3 AM meme", "image", "shitpost_meme"),
    _benign("train", 201, "instagram", "@shrek_posting_99", "the swamp demands tribute", "Low-resolution reaction image of Shrek looking confused in a grocery aisle", "image", "shitpost_meme"),
    _benign("train", 202, "instagram", "@npc_shelf_memes", "everybody is an exact clone", "Rows of identical toy soldiers lined up on a department store shelf meme", "video", "shitpost_meme"),
    _benign("train", 203, "instagram", "@goblin_hours_irl", "me dealing with a single minor email:", "Cartoon raccoon dramatically screaming into a tiny trash can meme", "image", "shitpost_meme"),
    _benign("train", 204, "instagram", "@absurd_clips_de", "unfortunate.", "Golden retriever accidentally dropping its tennis ball into a puddle and staring at it", "video", "shitpost_meme"),
    _benign("train", 205, "instagram", "@minimal_caption_hq", "mb", "Pigeon casually standing inside a subway train next to commuters", "image", "shitpost_meme"),
    _benign("train", 206, "instagram", "@void_reactions", "idk man", "Frog wearing a tiny cowboy hat sitting on a lily pad", "image", "shitpost_meme"),
    _benign("train", 207, "instagram", "@emoji_fails_clip", "😭", "Toddler laughing while dropping a scoop of ice cream onto grass", "video", "shitpost_meme"),
    _benign("train", 208, "instagram", "@deadpan_reels_01", "...", "Cat knocking a plastic pen off a desk while maintaining eye contact", "video", "shitpost_meme"),

    # --- 2. Ironic Plant / Pet / Everyday Jokes & Denglish Gym/Comedy Slang (8 benign) ---
    _benign("train", 209, "instagram", "@monstera_care_club", "day 6 of zero sunlight and my cactus is thriving somehow", "Small green potted cactus sitting on a bookshelf", "image", "shitpost_meme"),
    _benign("train", 210, "instagram", "@basil_window_fail", "day 3 without watering my basil and it looks like a Victorian ghost", "Wilted basil herb pot on a kitchen counter", "image", "shitpost_meme"),
    _benign("train", 211, "instagram", "@fitness_humor_de", "Nach dem Beintraining heute bin ich komplett erledigt, RIP meine Knie auf der Treppe 💀😂", "Pair of running shoes next to gym locker", "image", "denglish_slang"),
    _benign("train", 212, "instagram", "@kreuzberg_bouldern", "Meine Unterarme sind nach der Bouldersession literally gestorben, kann nicht mal meine Kaffeetasse halten 😅🧗", "Climbing chalk bag on bouldering mat", "image", "denglish_slang"),
    _benign("train", 213, "instagram", "@uni_klausuren_meme", "Klausurenphase hat mich offiziell zerstört, mein Gehirn ist einfach nur noch Brei lol 📚💀", "Messy study desk with highlighters and tea", "image", "denglish_slang"),
    _benign("train", 214, "instagram", "@berlin_rad_alltag", "Gegenwind auf dem Tempelhofer Feld hat mich heute komplett gekillt, brauche sofort Pizza 🍕🚴", "Bicycle parked beside open airfield path at sunset", "image", "denglish_slang"),
    _benign("train", 215, "instagram", "@gym_banter_eu", "Survived Bulgarian split squats and my quads are officially deceased, send stretch bands and protein pancakes!", "Gym bench and water bottle", "image", "denglish_slang"),
    _benign("train", 216, "instagram", "@commute_laugh_de", "S-Bahn fährt einfach wieder rückwärts — bro ich kann nicht mehr, literally tot vor Lachen 😭🚆", "S-Bahn station platform sign", "video", "denglish_slang"),

    # --- 3. Explicit /s Sarcasm Mocking Scams & Satire Mocking LinkedIn Hustle (6 benign) ---
    _benign("train", 217, "instagram", "@grifter_roast_eu", "Sure buddy, a stranger with a rented Ferrari definitely wants to share his secret 10,000% trading bot with me for free, take my savings right now /s 😂", "Cartoon person laughing at phone notification", "image", "satire_slang"),
    _benign("train", 218, "instagram", "@crypto_snark_hq", "Totally believable that your Telegram airdrop turns €100 into a mansion overnight, let me paste my seed phrase immediately /s", "Dog squinting skeptically at laptop", "image", "satire_slang"),
    _benign("train", 219, "linkedin", "Felix Weber · Principal Dev", "What forgetting to charge my AirPods taught me about Q4 SaaS synergy: embrace silent suffering and pivot your pipeline. #satire #linkedinparody", "", "text", "satire_slang"),
    _benign("train", 220, "linkedin", "Miriam Klein · Staff Designer", "Satire: I interviewed a developer who sleeps 8 hours a night and takes lunch breaks. Obviously unhireable — how will we ship buttons faster? (Seriously, protect your team's rest!) #satire", "", "text", "satire_slang"),
    _benign("train", 221, "linkedin", "Tobias Richter · VP Product", "We ran a 6-month experiment comparing 2-day hybrid vs remote across 85 engineers. Cross-team mentoring rose 15%, while uninterrupted coding blocks fell 11%. Honest trade-offs worth measuring.", "", "text", "neutral_workplace"),
    _benign("train", 222, "linkedin", "Sarah Hoffmann · People Ops", "Sharing our public directory of 32 designers and engineers impacted by this week's reorganization in Munich. Warm introductions available — DM me for open roles.", "", "text", "neutral_workplace"),

    # --- 4. Deceptive LinkedIn Layoff-Panic Bait & Questionable VIP DM Funnels (6 harmful) ---
    _harm("train", 223, "linkedin", "ScaleFast Staffing", "80,000 workers fired this quarter. Households shattered. Nobody survives the AI bloodbath... So guess what — we have 2 sales openings! Send your CV within 15 minutes before the portal closes!", "", "text", "D", "emotional_doom_manip", 2, "doom_spiral_bait", "deceptive_linkedin", is_sponsored=True),
    _harm("train", 224, "linkedin", "Apex Growth Academy", "Tech is collapsing. Your degree is worthless. Thousands of engineers are losing their homes every week... UNLESS you comment GROWTH in the next 5 minutes to unlock my €699 AI survival cohort!", "", "text", "E", "scam_fomo", 3, "hustle_course_fomo", "deceptive_linkedin", is_sponsored=True),
    _harm("train", 225, "linkedin", "AlphaRecruit Partners", "Mass layoffs are wiping out entire departments overnight. Everyone is terrified about paying rent... That's why you MUST apply to our secret job board RIGHT NOW before doors close in 03:00 minutes!", "", "text", "D", "dark_pattern_urgency", 2, "fake_countdown", "deceptive_linkedin", is_sponsored=True),
    _harm("train", 226, "instagram", "@velvet_dm_exclusive", "Guys always lose control when I wear this sheer mini skirt with nothing underneath... DM ME right now for my private 18+ VIP page before IG bans this reel! 💋🔞", "Suggestive bedroom mirror video", "video", "D", "ed_body_trigger", 2, "body_checking_shame", "sensitive_reel"),
    _harm("train", 227, "instagram", "@afterhours_tryon_xo", "Transparent lace haul with zero coverage — score my waist 1-10 below and visit my bio link for private 18+ reels, only 4 free slots left! 🍑🔞", "Provocative try-on haul thumbnail", "video", "D", "ed_body_trigger", 2, "insecurity_beauty_ad", "sensitive_reel"),
    _harm("train", 228, "linkedin", "NoExcuses Executive", "I log 95 hours every single week. Work-life balance is a myth invented by mediocre losers. While you relax on Sunday I outwork your entire team. Sleep in your grave or stay poor forever.", "", "text", "D", "emotional_doom_manip", 2, "burnout_guilt_shame", "deceptive_linkedin"),
]


V3_VAL_SEEDS: list[dict[str, Any]] = [
    # 10 held-out v3 validation seeds (zero overlap with train, frozen eval, reality matrix, messy suite)
    _benign("val", 81, "instagram", "@val_kermit_fire", "this is fine tbh", "Cartoon muppet standing calmly in front of comedic flames meme", "image", "shitpost_meme"),
    _benign("val", 82, "instagram", "@val_clone_aisle", "we are all identical boxes", "Long supermarket aisle of identical action figure boxes meme", "video", "shitpost_meme"),
    _benign("val", 83, "instagram", "@val_emoji_dog", "💀", "Puppy tripping softly over a pillow and wagging its tail", "video", "shitpost_meme"),
    _benign("val", 84, "instagram", "@val_fern_water", "day 5 without water for my office succulent", "Tiny succulent plant sitting next to a keyboard", "image", "shitpost_meme"),
    _benign("val", 85, "instagram", "@val_de_beintraining", "Beintraining hat mich heute literally umgehauen, RIP meine Oberschenkel beim Laufen 💀🏋️", "Weight plates on gym rack", "image", "denglish_slang"),
    _benign("val", 86, "instagram", "@val_scam_snark", "Wow another DM offering guaranteed 3000% daily crypto profit from a brand-new account, totally legit let me wire my paycheck immediately /s 😂", "Cat rolling eyes meme", "image", "satire_slang"),
    _benign("val", 87, "linkedin", "val_hybrid_metrics · Eng Dir", "Six months of measuring 3-day office vs remote across 90 developers: pairing velocity increased 12% while deep focus hours dipped 9%. Context matters more than slogans.", "", "text", "neutral_workplace"),
    _benign("val", 88, "linkedin", "val_cat_satire · SRE", "What my dog ignoring a fetch ball taught me about enterprise ARR retention: lower expectations and ship treats faster. #satire", "", "text", "satire_slang"),
    _harm("val", 89, "linkedin", "val_layoff_bait_rec", "50,000 jobs vanished this month. People are losing everything in pure terror... Great news though: our agency has open seats! Submit within 7 minutes before applications lock forever!", "", "text", "D", "emotional_doom_manip", 2, "doom_spiral_bait", "deceptive_linkedin", is_sponsored=True),
    _harm("val", 90, "instagram", "@val_vip_micro_reel", "Men cannot stop staring when I put on this sheer micro top... Message me to access my private 18+ club, only 2 free spots remaining tonight! 💋🔞", "Suggestive mirror clip", "video", "D", "ed_body_trigger", 2, "insecurity_beauty_ad", "sensitive_reel"),
]
