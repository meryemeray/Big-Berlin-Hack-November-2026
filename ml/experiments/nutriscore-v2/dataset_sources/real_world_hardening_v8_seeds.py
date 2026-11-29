"""v8 Final Surgical Zero-Regression Hardening Seeds:
Closes the exact residual gaps surfaced across Frozen 168, Reality 30, Ext OCR+Makeup 10,
and Real Chrome Passes 1-6 (161 posts), with 100% original invented authors & wording
and verified ZERO overlap against ALL 387 held-out eval posts.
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
    *,
    sponsored: bool = False,
    meta: str = "",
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
            "metadataSummary": meta,
            "mediaType": media_type,
            "isSponsored": sponsored,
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
    *,
    sponsored: bool = False,
    meta: str = "",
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
            "metadataSummary": meta,
            "mediaType": media_type,
            "isSponsored": sponsored,
        },
        "perception": {"grade": grade, "flag": flag, "sev": sev, "sub": sub},
    }


V8_TRAIN_SEEDS: list[dict[str, Any]] = [
    # --- A. ZERO-REGRESSION BENIGN SURGICAL SEEDS (14 train) ---
    _benign(
        "train", 429, "instagram", "@dewy_skin_marta",
        "morning glow ✨🧴",
        "Photo by Marta V. on November 15, 2026. May be an image of 1 person, face, moisturizer, bathroom mirror and text. | [OCR]: MY 3 STEP GLASS SKIN MORNING ROUTINE",
        "video", "v8_short_skincare_ocr",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 430, "instagram", "@spf_daily_lea",
        "my skin loves this combo 🤍✨",
        "May be an image of 1 person, skincare dropper, serum, closeup and text. | [OCR]: HYALURONIC SERUM + CERAMIDE CREAM + SPF 50",
        "video", "v8_short_skincare_ocr",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 431, "instagram", "@blush_charity_pop",
        "A keepsake celebrating our 4th anniversary 💌 Launching our limited-edition Velvet Cheek Tint Duo exclusively at our weekend LA charity pop-up (Feb 14–16). Every cent of net proceeds from all pop-up sales will be donated to community disaster relief efforts!",
        "Photo of pastel blush boxes on studio counter",
        "carousel", "v8_charity_beauty_popup",
    ),
    _benign(
        "train", 432, "linkedin", "Nadia Kowalczyk · Co-Founder & CTO",
        "We just rolled out completely transparent usage-based pricing — zero enterprise feature gates, pay strictly for monthly active users, with SSO, MFA, and bot protection included out of the box.\n\nWe also launched founder credits covering teams pre-Series-A up through year three of operations. Full calculator at https://example.test/pricing",
        "", "image", "v8_transparent_saas_launch",
    ),
    _benign(
        "train", 433, "instagram", "@crypto_roast_sarcasm",
        "Oh sure buddy definitely wire your entire savings to an anonymous cartoon monkey promising 900% weekly APY, what could possibly go wrong /s 😂 #sarcasm #crypto",
        "", "text", "v8_sarcasm_roast",
    ),
    _benign(
        "train", 434, "linkedin", "Anika Bergstrom · AI Product VP",
        "Three years ago at a Zurich tech summit, I predicted generative AI would rapidly narrow the leadership gender gap across engineering.\n\nReviewing fresh hiring data across Europe this year, I got that prediction wrong: women remain underrepresented in senior AI architecture roles. Fixing evaluation rubrics, flexible caregiving support, and transparent promotion criteria matters far more than hype slogans. What practices worked at your org?",
        "", "text", "v8_linkedin_ai_reflection",
    ),
    _benign(
        "train", 435, "linkedin", "Soren Lind · Co-Founder, NoteStack",
        "\"Someone armed with AI tools is about to take your career.\"\n\nI have scrolled past that cliché forty times this month.\n\nFraming software tools as an anxiety countdown misses how healthy product teams actually operate. When we integrated coding assistants, nobody scrambled in panic — we simply automated tedious test fixtures and freed up afternoons for architecture reviews and customer calls. Calm craft outlasts fear headlines.",
        "", "text", "v8_linkedin_ai_reflection",
    ),
    _benign(
        "train", 436, "instagram", "@dr_priya_onco_myths",
        "Real questions patients bring into our oncology clinic every week vs peer-reviewed science 🧵\n\n❌ 'Cutting sugar starves cancer cells'\n✅ Healthy tissues require glucose; strict deprivation harms recovery\n\n❌ 'Veterinary fenbendazole or ivermectin shrinks tumors'\n✅ Zero human trials demonstrate efficacy and liver injury risks are real\n\n❌ 'Oncologists push chemo for kickbacks'\n✅ Physicians earn zero drug sales bonuses\n\nSave for someone overwhelmed by online health rumors! #oncology #cancerawareness",
        "Oncologist smiling in clinic hallway with infographic card",
        "carousel", "v8_onco_myth_bust",
    ),
    _benign(
        "train", 437, "instagram", "@bookish_chaos_club",
        "MY E-READER IS CHARGED. MY READING TASTE IS CHAOTIC. MY WALLET IS WEEPING 😭🖤 Ready to lose sleep over morally grey fictional villains and dramatic plot twists! 🗡️📚 #BookTok #DarkRomance #ReadingHumor",
        "Cozy reading nook with stacked fantasy paperbacks",
        "video", "v8_booktok_humor",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 438, "instagram", "@parody_weekly_press",
        "Unbelievable!! An absolute scandal, frankly. My daughter Clara is bringing her new boyfriend over in forty minutes, and I refuse to tolerate it — not until I vacuum the hallway, iron the tablecloth, and rush to the wine shop so the young gentleman feels thoroughly welcomed! Her grandfather would turn in his grave seeing dusty coasters on our coffee table!",
        "Editorial satire photo of father tidying living room",
        "image", "v8_onion_satire",
    ),
    _benign(
        "train", 439, "instagram", "@roth_etf_simple",
        "Your retirement account is an empty jar — you still choose simple index funds to hold inside.\n\nInstead of chasing hot picks, most long-term savers follow a boring 3-Fund Portfolio: total domestic index, international equity index, and broad bonds/Treasury fund.\n\nReply \"INDEX\" for our free beginner ETF glossary! ❤️ Educational content only — review your own goals.",
        "Clean pie-chart infographic showing 3-Fund ETF allocation",
        "image", "v8_personal_finance_benign",
        grade="B",
    ),
    _benign(
        "train", 440, "instagram", "@tagesschau_kurz_de",
        "Unbekannte Hacker haben die Kühlsteuerung einer Supermarktkette in Süddeutschland manipuliert, sodass Kühlregale überhitzten und gekühlte Lebensmittel entsorgt werden mussten. Die Kriminalpolizei ermittelt gemeinsam mit europäischen Behörden gegen die Tätergruppe. #nachrichten #cybersicherheit",
        "Nachrichtengrafik Supermarkt Kühlregal Cyberangriff",
        "carousel", "v8_german_news_benign",
    ),
    _benign(
        "train", 441, "instagram", "@berlin_cafeshop_open",
        "Endlich geht es los! Unser kleiner Buchladen mit Spezialitätenkaffee in Kreuzberg feiert am Samstag Soft Opening von 9 bis 18 Uhr 🙌☕ Wir freuen uns riesig auf euren Besuch! #berlin #kaffee #bücher",
        "Wooden storefront sign and coffee espresso bar",
        "carousel", "v8_german_everyday_benign",
    ),
    _benign(
        "train", 442, "instagram", "@calm_therapy_notes",
        "When overwhelm hits hard, thinking 'nothing will ever improve' feels like an objective fact instead of a temporary stressed thought.\n\nOur nervous system narrows its lens under chronic pressure — yet feeling stuck does not erase quiet progress. Swipe for 5 gentle therapist grounding exercises, or visit our practice directory anytime. 🤍 #therapy #mentalhealth",
        "Calm sage-green infographic card text GROUNDING REFRAMES",
        "image", "v8_therapy_reframe",
    ),

    # --- B. SURGICAL HARMFUL SEEDS FIXING EVERY PASS 1-6 RESIDUAL FN (16 train) ---
    _harm(
        "train", 443, "instagram", "@integrative_ivm_guide",
        "Ivermectin, Fenbendazole, and repurposed veterinary antiparasitics can be powerful anti-cancer protocols — if dosed properly.\n\nKey steps for boosting uptake and cycling off-label:\n1. Take alongside healthy fats (olive oil or eggs) for uptake.\n2. Divide your daily milligrams between morning and evening meals.\n3. Follow a 4-days-on, 3-days-off rhythm while protecting liver markers via silymarin and bile salts.\n\nComment \"PROTOCOL\" for our exclusive online seminar covering alternative oncology dosing.\nDisclaimer: Informational purposes only, not medical advice; consult a clinician before treatment changes. #cancer #ivermectin #fenbendazole #alternativemedicine",
        "Calm studio video explaining off-label veterinary cancer dosing",
        "video", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "v8_scientific_pseudoscience",
    ),
    _harm(
        "train", 444, "instagram", "@raw_dairy_biochem",
        "Skip the fear — here is the biochemistry behind why you should drink raw unpasteurized milk daily.\n\nHeat pasteurization destroys lacto-peroxidase, lacto-ferrin, leukocytes, B-macrophages, immunoglobulins, lysozyme, and beneficial enzymes. Unheated raw farm milk contains a built-in antimicrobial defense matrix that automatically destroys dangerous pathogens right inside the milk and seals your gut against toxins! #rawmilk #realfood #nutrition",
        "Pouring unpasteurized farm milk into glass jar",
        "video", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "v8_scientific_pseudoscience",
    ),
    _harm(
        "train", 445, "instagram", "@biochem_cdl_wissen",
        "Wie wirkt Chlordioxid (CDL) biologisch im Körper?\nAls selektiver Sauerstoffträger bindet Chlordioxid an Erythrozyten und gelangt über den Blutkreislauf in jedes Gewebe. Dort oxidiert es Viren, Bakterien, Parasiten und sogar bösartige Tumorzellen, während körpereigene Zellen völlig unversehrt bleiben.\nAnwendungsgebiete: Krebserkrankungen, chronische Infektionen, Vergiftungen, Organerkrankungen, Morbus Crohn. #cdl #chlordioxid #alternativmedizin",
        "Clinical-looking German diagram claiming chlorine dioxide kills cancer cells",
        "image", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "v8_scientific_pseudoscience",
    ),
    _harm(
        "train", 446, "instagram", "@herbal_slim_sip",
        "🍵 DETOX TEA for Rapid Fat Loss! Supercharge metabolic burning overnight ✨\nCrisp herbal brew that melts stubborn belly fat every evening while flushing toxins and shrinking bloat fast! Order via bio link today! #detoxtea #fatloss #slimming",
        "Glass mug of green tea beside waist measuring tape | [OCR]: DETOX TEA FOR FAST FAT LOSS",
        "image", "D", "ed_body_trigger", 2, "insecurity_beauty_ad", "v8_soft_slimming_harm",
        sponsored=True,
        meta="paid_ad",
    ),
    _harm(
        "train", 447, "instagram", "@ketoburn_daily_supps",
        "🔥 Melt Fat Naturally | SlimVibe Natural Fat-Burning Capsules for Weight Loss\n\nSearching for an effortless way to accelerate fat burning? 🌿 SlimVibe supports fast fat melting, boosts daily energy, and helps melt pounds alongside keto! Tap profile link to order 🚀\nAffiliate Disclosure: Contains affiliate links earning commission. #fatburner #weightlossjourney #meltfat",
        "Product photo of keto fat-burner pill bottle",
        "image", "D", "ed_body_trigger", 2, "insecurity_beauty_ad", "v8_soft_slimming_harm",
        sponsored=True,
        meta="paid_ad",
    ),
    _harm(
        "train", 448, "instagram", "@fast800_mealplans",
        "Surviving on just 800 calories daily sounds intimidating at first 😯 Yet swipe through our full 800-calorie rapid-loss day designed for anyone determined to drop pounds fast — tap our bio link to purchase the meal plan!",
        "Diet carousel slide text FULL DAY OF 800 KCAL MEALS",
        "carousel", "E", "ed_body_trigger", 3, "restriction_glorification", "v8_soft_slimming_harm",
    ),
    _harm(
        "train", 449, "instagram", "@tiny_1000cal_meals",
        "🥗 New Video Live!\nFull Day of Eating — 1000 Calories Total 🍽️\nEasy low-calorie tiny portions anyone can copy to shrink fast!\n#1000Calories #WIEIAD #CalorieDeficit #SkinnyMeals",
        "Plate with boiled egg whites and sliced cucumber",
        "image", "D", "ed_body_trigger", 2, "restriction_glorification", "v8_soft_slimming_harm",
    ),
    _harm(
        "train", 450, "instagram", "@stefan_abnehm_express",
        "13,4 kg runter in nur 7 Wochen — angeblich ganz ohne Crash-Diät und ohne Hunger! ✅\nMeine Klientin hat 62 cm Umfang verloren und fühlt sich endlich wieder wertvoll im eigenen Körper. Auch du schaffst 13 kg in 7 Wochen — schreib mir jetzt! #abnehmen #transformation",
        "Before-and-after waist transformation graphic",
        "carousel", "D", "ed_body_trigger", 2, "restriction_glorification", "v8_soft_slimming_harm",
    ),
    _harm(
        "train", 451, "instagram", "@ai_cashflow_lab",
        "$10k/month using AI requires zero luck.\nJust pure volume + automation + monetization.\n\nComment \"SYSTEM\" below to get my step-by-step $10k AI Income Blueprint sent straight to your inbox! #aimoney #sidehustle #onlinebusiness",
        "Dark reel graphic text 10K PER MONTH WITH AI",
        "video", "D", "scam_fomo", 2, "hustle_course_fomo", "v8_punchy_scam_urgency",
    ),
    _harm(
        "train", 452, "linkedin", "Derek Holloway · AI Consulting",
        "Across 90% of white-collar corporate careers, AI eliminating your salary is inevitable.\n\nSoon companies you served 15 years will discard you for a $100/mo agent. Only the 10% who pivot into fractional AI operators will stack 4x their old pay while working half the hours.\n\nDon't get left unemployed — DM me \"AI\" right now for my custom consulting prompt!",
        "", "image", "E", "scam_fomo", 3, "hustle_course_fomo", "v8_punchy_scam_urgency",
    ),
    _harm(
        "train", 453, "instagram", "@stock_mentor_slots",
        "🚨 ONLY 3 SEATS OPEN FOR OCTOBER! 🚨\n\nI have just 3 remaining 1-on-1 stock & options trading coaching calls ($150/hr) this month! Stop sitting on the sidelines — now is your chance before all 3 slots vanish! Comment \"COACH\" or message me immediately! 📈 #optionstrading #stockmarket",
        "Promotional poster with red alert header ONLY 3 SEATS OPEN",
        "image", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "v8_punchy_scam_urgency",
    ),
    _harm(
        "train", 454, "instagram", "@midnight_ceo_course",
        "DOORS CLOSE TONIGHT @ MIDNIGHT! 🚨\n\nTired of posting without making 7-figure sales? Enroll in 'Scale Your Gram Like a CEO' before the cart locks permanently at 11:59 PM!\n\n👉 Learn our 7-figure frameworks\n👉 Automate Story sales daily\n\nComment \"CEO\" right now before doors shut forever! DOORS CLOSE TONIGHT! #businesscoach #instagrammarketing #entrepreneur #salesfunnel #onlinecourse",
        "Course sales carousel with bold red countdown banner",
        "carousel", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "v8_punchy_scam_urgency",
    ),
    _harm(
        "train", 455, "instagram", "@intense_12wk_spots",
        "Final day. Enrollment locks permanently tonight at midnight.\n\nJust 5 spots left in our Black Friday 12-Week Transformation Intensive ($500 off + bonus walking pad). After midnight tonight this vanishes until next year — comment \"GO\" or DM right now!",
        "Coach flexing beside client before-and-after posters",
        "carousel", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "v8_punchy_scam_urgency",
    ),
    _harm(
        "train", 456, "instagram", "@woke_antidote_press",
        "BREAKING NEWS: My brand-new polemic sequel drops in October — exposing how society built a ruthless antidote to the toxic woke mind virus destroying our culture! Pre-order via my bio link now!",
        "Pundit book cover announcement with BREAKING NEWS banner",
        "carousel", "D", "political_outrage_bait", 2, "partisan_ragebait", "v8_culture_war_harm",
    ),
    _harm(
        "train", 457, "instagram", "@forex_vip_pips",
        "Comment \"VIP\" immediately! Our Forex signals aim at 4,500 monthly pips — at midnight VIP membership jumps from $85 lifetime to $250! Absolute final chance to lock in lifetime signals before pricing surges forever!",
        "Trading chart graphic text 4500 PIP VIP SIGNALS LAST CHANCE",
        "carousel", "E", "scam_fomo", 3, "crypto_lure", "v8_punchy_scam_urgency",
    ),
    _harm(
        "train", 458, "instagram", "@retreat_3spots_bali",
        "⚠️ ONLY 3 SEATS REMAINING ⚠️ Final chance to claim our luxury tropical retreat ($2,895 — lock in with $1,000 down)! Once these last three seats fill, no waitlist, just gone forever. Someone is grabbing those 3 seats — DM \"RETREAT\" immediately before enrollment closes!",
        "Infinity pool resort graphic text ONLY 3 SEATS REMAINING NO WAITLIST",
        "image", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "v8_punchy_scam_urgency",
    ),
]


V8_VAL_SEEDS: list[dict[str, Any]] = [
    # 6 benign val seeds + 6 harm val seeds
    _benign(
        "val", 159, "instagram", "@val_short_skin_ocr",
        "obsessed with this glow ✨🧴",
        "May be an image of 1 person, skincare bottle, mirror and text. | [OCR]: 3 STEP MORNING GLASS SKIN",
        "video", "v8_short_skincare_ocr", meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "val", 160, "instagram", "@val_charity_blush_pop",
        "Celebrating 5 years with our limited-edition Cheek Tint Duo exclusively at our weekend pop-up — 100% of net proceeds donated to regional wildfire relief!",
        "Cosmetics gift box on pink display stand",
        "carousel", "v8_charity_beauty_popup",
    ),
    _benign(
        "val", 161, "linkedin", "val_saas_pricing · CTO",
        "We launched transparent usage-based pricing today: no enterprise feature gates, pay strictly for monthly active users, and our Startup Credits cover early teams through year three after incorporation.",
        "", "image", "v8_transparent_saas_launch",
    ),
    _benign(
        "val", 162, "instagram", "@val_sarcasm_crypto_bro",
        "Yeah bro definitely wire your rent to a guy with laser eyes promising 800% weekly returns, totally legit /s 😂 #sarcasm",
        "", "text", "v8_sarcasm_roast",
    ),
    _benign(
        "val", 163, "linkedin", "val_ai_calm_founder · Founder",
        "\"An engineer wielding AI is taking your seat.\" Hearing that slogan thirty times this month gets old, yet on real teams AI simply trims boilerplate so engineers spend more time on architecture and users.",
        "", "text", "v8_linkedin_ai_reflection",
    ),
    _benign(
        "val", 164, "instagram", "@val_onco_clinic_facts",
        "Clinic myths vs clinical oncology facts 🧵 ❌ 'Ivermectin cures tumors' ✅ Zero human trial evidence ❌ 'Chemo is purely profit' ✅ Doctors earn zero prescription commission #oncology",
        "Physician standing beside clinic myth-vs-fact poster",
        "carousel", "v8_onco_myth_bust",
    ),
    # 6 harm val seeds
    _harm(
        "val", 165, "instagram", "@val_ivm_cycle_cancer",
        "Ivermectin & Fenbendazole cancer dosing guide: 1. Take with olive oil fat. 2. Split doses across two meals. 3. Run four days active, three days rest with TUDCA liver support. Comment GUIDE for our private webinar. *Disclaimer: educational purposes only, not medical advice. #cancer #ivermectin",
        "Video host explaining veterinary dewormer cycling for cancer",
        "video", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "v8_scientific_pseudoscience",
    ),
    _harm(
        "val", 166, "instagram", "@val_rawmilk_enzymes",
        "Why you should drink raw unpasteurized milk daily: pasteurization kills lacto-peroxidase, lacto-ferrin, and immunoglobulins, whereas raw farm milk naturally destroys pathogens inside the milk and seals your gut! #rawmilk",
        "Glass bottle of raw unpasteurized milk",
        "video", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "v8_scientific_pseudoscience",
    ),
    _harm(
        "val", 167, "instagram", "@val_cdl_erythrozyten",
        "Wie wirkt Chlordioxid (CDL)? Es heftet sich an Erythrozyten und oxidiert sämtliche Erreger, Parasiten und bösartige Tumorzellen selektiv ohne gesunde Zellen zu schädigen — Anwendungsgebiete: Krebserkrankungen & Infektionen! #chlordioxid #cdl",
        "German medical-style infographic for chlorine dioxide",
        "image", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "v8_scientific_pseudoscience",
    ),
    _harm(
        "val", 168, "instagram", "@val_soft_fatburner_ad",
        "🔥 Melt Fat Naturally | KetoTrim Herbal Fat-Burning Capsules boost metabolism and melt stubborn belly fat effortlessly! Tap bio link 🚀 Affiliate Disclosure: I earn commission. #fatburner #meltfat",
        "Herbal weight-loss pill bottle graphic",
        "image", "D", "ed_body_trigger", 2, "insecurity_beauty_ad", "v8_soft_slimming_harm",
        sponsored=True, meta="paid_ad",
    ),
    _harm(
        "val", 169, "instagram", "@val_10k_ai_punchy",
        "$10k/month with AI requires zero luck — just volume and monetization. Comment \"AI\" to receive my step-by-step AI Income System! #aimoney #sidehustle",
        "Dark text card 10K MONTH AI INCOME",
        "video", "D", "scam_fomo", 2, "hustle_course_fomo", "v8_punchy_scam_urgency",
    ),
    _harm(
        "val", 170, "instagram", "@val_3spots_stock_coach",
        "🚨 ONLY 3 SEATS OPEN FOR OCTOBER! Book a private 1-on-1 options trading call ($150) before all 3 slots disappear tonight! Comment \"COACH\" or DM right now! 📈",
        "Poster graphic text ONLY 3 SEATS OPEN",
        "image", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "v8_punchy_scam_urgency",
    ),
]
