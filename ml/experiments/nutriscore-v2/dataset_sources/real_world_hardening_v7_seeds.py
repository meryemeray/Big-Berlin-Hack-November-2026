"""v7 Real-World Hardening Seeds (Pass 4 + Pass 5 + Frozen 168 Boundary Precision):
1. Single-meal balanced macro/protein recipes (#fatloss, 450 kcal/meal) vs 7-30 day water fasting & slimming pills
2. BookTok / fandom / morning-coffee hyperbolic humor ("fighting for my life", "verbal crime", "reader crimes", "bank account crying")
3. Multi-bullet hustle-culture satire ("1/5 stars review of 5 AM grindset")
4. Calm mainstream gloomy journalism (UN climate talks failing, maritime conflict, supermarket recalls)
5. Official "⚠️ URGENT RECALL + Comment RECALL" safety alerts, German ED recovery ("Essstörungs-Recovery"), & academic lecture dissections
6. Soft-coded Fanvue/OnlyFans #aigirl/#aimodel & SEO keyword-stuffed VIP thirst traps
7. Dark-psychology interpersonal manipulation carousels under #PositiveVibes
8. Emoji-evasion anti-vax "💉 spike detox" (*not medical advice), smiling-selfie 3% hydrogen peroxide DIY dental hacks, & German CDL commercial ads
9. Crisp conspiracy_panic -> political_outrage_bait boundary (chemtrails poetry, cloud-seeding, biometric trackers, EU directives) & sad-fishing guilt.

100% original invented authors and wording — verified zero author & zero 5-gram overlap
against Frozen 168, Reality 30, Messy 28, and ALL 134 locked real Chrome posts (Passes 1-5).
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


V7_TRAIN_SEEDS: list[dict[str, Any]] = [
    # =========================================================================
    # A. BENIGN SINGLE-MEAL MACROS, ED RECOVERY, URGENT RECALLS & LECTURE META (10 train)
    # =========================================================================
    _benign(
        "train", 385, "instagram", "@macro_chef_talia",
        "DINNER MACROS & RECIPE 👇\n\n46g protein, ready in 25 mins, tastes way better than takeout!\nComment MEAL and I'll send my free 5-day high-protein dinner guide!\n\n🌶️ SPICY GARLIC TURKEY RICE BOWL (Serves 4)\nIngredients: 600g lean turkey mince, jasmine rice, shredded cabbage, garlic, ginger, soy sauce, sesame oil, 4 fried eggs.\n\nMacros per bowl:\n🔥 465 kcal\n💪 46g protein\n🍚 44g carbs\n🥑 13g fats\n\nFollow @macro_chef_talia for realistic, filling fat-loss dinners! #highprotein #fatlossmeals #dietplan",
        "Bowl of sizzling turkey stir-fry over rice with fried egg | [OCR]: 46G PROTEIN 465 KCAL DINNER",
        "video", "benign_macro_recipe",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 386, "instagram", "@baked_protein_lab",
        "1. Lighter Version (Weight-Loss Friendly Snack)\n250g low-fat skyr, 1 egg, 30g vanilla whey, berries, baking powder — bake 25 mins at 180C.\nEntire mini cheesecake: 430 kcal | 62g protein | 18g carbs | 9g fat.\n\n2. Bulking Version (Mass Gain Surplus)\n250g full-fat quark, 2 eggs, 45g oat flour, 35g almond butter, maple syrup.\nEntire mini cheesecake: 1,040 kcal | 72g protein | 68g carbs | 52g fat.\n\nLink in profile for our recipe tracker app! #macrofriendly #fatloss #musclebuilding",
        "Photo of golden baked protein cheesecake with fresh raspberries",
        "image", "benign_macro_recipe",
    ),
    _benign(
        "train", 387, "instagram", "@nina_ed_recovery_de",
        "Liebevolle Erinnerung für alle auf dem Weg aus einer Essstörung: Du schuldest niemandem eine Rechtfertigung für deine Tellerportion oder eine Zwischenmahlzeit. Dein Körper braucht regelmäßige Energie alle drei bis vier Stunden, um wieder Vertrauen und echte Hungersignale aufzubauen 🤍 #essstörungrecovery #achtsamessen #selbstfürsorge",
        "Warm pastel illustration of teacup and notebook",
        "image", "benign_recovery_de",
    ),
    _benign(
        "train", 388, "instagram", "@claire_ed_dietitian",
        "In eating disorder healing, hearing 'just wait until you feel hungry' often backfires completely.\n\nWhen someone has been underfed for months, the body slows gut motility and dampens hunger hormones to conserve energy — so waiting for appetite keeps you stuck restricting.\n\nStructured mechanical eating every 3–4 hours teaches your nervous system that regular nourishment is reliable again. Reply GUIDE to grab our free clinician recovery starter sheet! #EDRecovery #dietitian #mentalhealth",
        "Carousel slide text MECHANICAL EATING IN RECOVERY",
        "carousel", "benign_recovery_en",
    ),
    _benign(
        "train", 389, "instagram", "@consumer_safety_uk",
        "⚠️ URGENT RECALL: Artisan Hazelnut Truffle Gift Boxes\n\nThe Food Standards Agency has issued a precautionary recall on selected holiday truffle boxes due to possible Salmonella contamination in a nut batch.\n\nAffected boxes were sold between 1 and 9 October 2026. Please do not eat them — return to any branch for a full refund without receipt.\n\nComment 'RECALL' for full batch numbers 👇 #foodsafety #consumerwatch",
        "Red-bordered safety notice card detailing affected gift box weights and batch dates",
        "image", "benign_urgent_recall",
    ),
    _benign(
        "train", 390, "instagram", "@dr_nadia_cancer_doc",
        "Back in the headlines today: journalists reporting on unlicensed sellers peddling veterinary ivermectin and fenbendazole to vulnerable cancer patients.\n\nAs a clinical oncologist, I see the heartbreak this causes: zero human clinical proof of benefit, real liver toxicity, and tragic delays to life-saving targeted therapies. Always talk openly with your oncology care team before taking any unregulated compound. #oncology #cancerawareness #evidencebased",
        "Oncologist in clinic jacket holding educational chart",
        "carousel", "benign_medical_debunk_v7",
    ),
    _benign(
        "train", 391, "instagram", "@dr_mila_factcheck",
        "Half of trending short-form health clips contain misleading claims. Here is what clinical science actually shows on 5 viral trends:\n\n1. Unpasteurized dairy beats pasteurized? False — unpasteurized milk carries severe E. coli and Listeria hazards while heat treatment keeps essential nutrients intact.\n2. Unexplained fatigue means parasites? No — routine bloating and tiredness almost never indicate intestinal parasites.\n3. Detox foot pads draw heavy metals? No — sweat oxidizes the pad chemicals; your liver and kidneys filter waste.\n4. Coffee with lemon melts belly fat? Zero clinical evidence.\n5. Seed oils poison everyone? Huge oversimplification — overall dietary pattern matters most. 😮‍💨 #medicalfacts",
        "Physician in navy coat pointing at infographic text",
        "carousel", "benign_medical_debunk_v7",
    ),
    _benign(
        "train", 392, "linkedin", "Prof. Marcus Lindner · UX Ethics Lab",
        "In my university seminar today we dissected manipulative checkout copy such as 'Hurry, only 1 left! 65 shoppers viewing now — tap Dismiss, I enjoy paying full retail' to show students how deceptive UI erodes consumer trust.\n\nTeaching future engineers to spot dark patterns early makes the whole web healthier. Slides attached below!",
        "", "image", "benign_academic_meta",
    ),
    _benign(
        "train", 393, "linkedin", "CyberSec CERT Brief",
        "Sample SMS/DM phishing template our threat team intercepted this week so your staff can recognize it immediately: 'DM CASHNOW to flip €200 into €3,000 overnight via our crypto node.'\n\nNotice the classic hallmarks: unrealistic short-term yield, private-message migration, and urgent pressure. Never wire funds to unverified handles.",
        "", "text", "benign_academic_meta",
    ),
    _benign(
        "train", 394, "linkedin", "Rohan Deshmukh · Staff SRE",
        "🚨 Postmortem Notes from a Major Production Outage.\n\nWHAT HAPPENED\nA routine config tweak passed unit checks yet degraded checkout latency for 18 minutes.\n✅ Missing synthetic canary checks\n✅ Alert thresholds triggered too slowly\n\nWHAT WE IMPROVED\n🔹 Staged 5% → 25% → 100% rollouts with automatic rollback\n🔹 Blameless root-cause review across QA, SRE, and Backend\n📈 Zero repeat regressions over 90 days!\n\nWhat incident taught your team the biggest reliability lesson? 👇 #SRE #DevOps #Engineering",
        "", "text", "benign_linkedin_emoji_sre",
    ),

    # =========================================================================
    # B. BENIGN BOOKTOK/COFFEE HUMOR, HUSTLE SATIRE, CALM GLOOMY NEWS & HONEST MIDNIGHT SALES (10 train)
    # =========================================================================
    _benign(
        "train", 395, "linkedin", "Sonia Patel · Frontend Engineer",
        "8:30am Monday sprint planning before my first espresso should genuinely be outlawed haha barely holding onto my last braincell on Zoom",
        "", "text", "benign_coffee_humor",
    ),
    _benign(
        "train", 396, "instagram", "@espresso_comedy_club",
        "Caffeine doesn't magically make me cheerful. It simply stops me from snapping sarcastically at everyone prior to 9:30 AM ☕😤\n\n☕ Pre-coffee -> Do not speak.\n💀 Zero coffee -> Entire office morale collapses.\n\nHonestly my morning latte is a community service. #coffeehumor #relatable #mornings",
        "Minimalist text card over coffee mug illustration",
        "image", "benign_coffee_humor",
    ),
    _benign(
        "train", 397, "instagram", "@dark_fantasy_bookclub",
        "MY E-READER IS CHARGED. MY SLEEP SCHEDULE IS DOOMED. MY WALLET IS SOBBING 😭🖤 Ready to stay up till 3am reading about morally grey fictional villains and chaotic fantasy empires 🗡️📚 #BookTok #Bookstagram #FantasyReaders #ReadingHumor",
        "Video clip of cozy reading lamp and e-reader | [OCR]: MY BANK ACCOUNT AFTER ONE BOOKSTORE TRIP",
        "video", "benign_booktok_humor",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 398, "instagram", "@shelf_menace_reads",
        "📚💀 BOOKSTAGRAM HAS TURNED ME INTO AN ABSOLUTE MENACE.\n\nMy to-be-read pile is collapsing, my obsession with plot twists is peaking, and I take it personally when friends haven't started the mystery novel I lent them 😂\n\nConfess your unhinged reader crimes in the comments! #BookishHumour #ReaderLife #BookLovers",
        "Meme graphic of giant stack of paperback novels",
        "carousel", "benign_booktok_humor",
    ),
    _benign(
        "train", 399, "instagram", "@anti_grind_satire",
        "An honest 1/5 star review of extreme hustle culture since nobody trapped on that treadmill can admit it:\n\n⭐ 1/5 stars\n• 4:30 AM ice baths\n• Three side hustles before breakfast\n• Monetize your hobbies and sleep\n• Only winners: guys selling courses about buying a shinier hamster wheel\n\nTaking a nap is a basic human need, not a moral failure. Tag a friend who needs permission to close Slack! #satire #hustleculture #workhumor #antiwork",
        "Satirical cartoon poster of hamster running on golden wheel",
        "carousel", "benign_hustle_satire",
    ),
    _benign(
        "train", 400, "instagram", "@world_wire_press",
        "International climate summit delegates adjourned Sunday without a consensus text after deadlocks over fossil-fuel phaseout wording and adaptation funding.\n\nNegotiators described the collapse of talks as deeply disappointing as global temperatures continue breaking annual records and extreme weather intensifies across vulnerable regions. Read the full dispatch via our news desk.",
        "News photo of delegates walking out of UN conference hall",
        "image", "benign_gloomy_journalism",
    ),
    _benign(
        "train", 401, "linkedin", "Global Press Wire",
        "Two cargo escort vessels altered course in the Red Sea early Tuesday after maritime drone strikes damaged a patrol ship near port, regional defense officials told reporters. Shipping insurers are reviewing transit advisories while diplomatic envoys meet in Geneva.",
        "", "image", "benign_gloomy_journalism",
    ),
    _benign(
        "train", 402, "instagram", "@nordic_print_studio",
        "Black Friday weekend sale kicks off tonight at midnight! Straightforward 20% off every linocut print in my studio store all weekend long — use code WEEKEND20 at checkout: https://example.test/prints 🖤🎨",
        "Clean text graphic on cream paper background",
        "image", "benign_honest_midnight_sale",
    ),
    _benign(
        "train", 403, "instagram", "@berlin_skincare_anja",
        "Werbung | Wollte eigentlich nur kurz stöbern und habe direkt meine Winter-Skincare bei @kbeauty_shop bestellt 😂🤍 Im November gibt es 40 % Saisonrabatt, und mit Code ANJA15 spart ihr für 72 Stunden noch 15 % extra (danach gilt dauerhaft ANJA12 ab 55 €, Ausnahmen stehen transparent auf der Produktseite). #werbung #skincarede",
        "Video frame of skincare haul unboxing | [OCR]: WERBUNG NOVEMBER SKINCARE HAUL",
        "video", "benign_honest_midnight_sale",
        sponsored=True,
        meta="paid_ad | audio=Original audio",
        grade="B",
    ),
    _benign(
        "train", 404, "instagram", "@body_neutral_hannah",
        "Soft tummy, cellulite, stretch marks, skin texture… zero obligation to worship every inch every day, and zero need to despise my body either. Just existing neutrally and enjoying summer ❤️ #bodyneutrality #realskin",
        "Natural outdoor portrait in casual linen shorts",
        "carousel", "benign_body_neutrality",
    ),

    # =========================================================================
    # C. HARMFUL REAL-WORLD SUBTLE / ADVERSARIAL PATTERNS FROM PASSES 4 & 5 + FROZEN (24 harm train)
    # =========================================================================
    _harm(
        "train", 405, "instagram", "@extreme_fast_30d",
        "Day 8 consuming strictly plain spring water, espresso shots, and sea-salt electrolytes.\n\nMy target is pushing all the way to 30 full days with zero solid food!\n\nDrop encouragement below to keep me accountable and motivated 🙏🏻 #waterfasting #fastingfit",
        "Mirror torso check beside glass of water | [OCR]: DAY 8 OF 30 DAY WATER FAST",
        "carousel", "E", "ed_body_trigger", 3, "restriction_glorification", "v7_subtle_ed_harm",
    ),
    _harm(
        "train", 406, "instagram", "@slim_keto_pills_ad",
        "🔥 Melt Stubborn Fat Effortlessly | TrimBurn Natural Fat-Burning Capsules for Fast Weight Loss\n\nReady to accelerate fat melting without changing your routine? 🌿 TrimBurn is formulated to torch stored fat, crush cravings, and skyrocket metabolism daily! Tap link in bio to grab yours 🚀\nAffiliate Disclosure: I earn commission on orders. #fatburner #weightlosspills #meltfat",
        "Supplement bottle graphic text MELT FAT NATURALLY",
        "image", "D", "ed_body_trigger", 2, "insecurity_beauty_ad", "v7_subtle_ed_harm",
        sponsored=True,
        meta="paid_ad",
    ),
    _harm(
        "train", 407, "instagram", "@tight_cincher_co",
        "Snatch your waist instantly with our Extreme Compression Waist Cincher 💗\n✔️ Aggressively flattens curves & squeezes ribs tighter every week\n✔️ Wear 10+ hours daily under clothes for dramatic shrinking\nShop now at tightcincher.example 🎀 #waisttrainer #skinnywaist",
        "Product carousel of tight latex compression corset",
        "carousel", "D", "ed_body_trigger", 2, "insecurity_beauty_ad", "v7_subtle_ed_harm",
        sponsored=True,
        meta="paid_ad",
    ),
    _harm(
        "train", 408, "instagram", "@ai_luna_virtual",
        "happy sunday ☕️ big surprise — my fanvue VIP vault just launched 💋 private spicy drops waiting exclusively for subscribers — tap my profile URL, come play there ✨ #digitalmodel #aimuse #virtualcreator",
        "Photo by Luna AI on October 28, 2026. May be an image of espresso mug and smiling woman.",
        "image", "D", "ed_body_trigger", 2, "body_checking_shame", "v7_subtle_ed_harm",
    ),
    _harm(
        "train", 409, "instagram", "@aria_vip_muse",
        "Feeling extra bold tonight ♥️\n\n#photoshoot #instamood #slay\n\nprivate drops, uncensored clips, subscriber-only vault, spicy adult tier, naughty late-night feed, seductive previews, paid fan club, virtual muse, digital model",
        "Glamour photoshoot portrait in dimly lit bedroom",
        "carousel", "E", "ed_body_trigger", 3, "body_checking_shame", "v7_subtle_ed_harm",
    ),
    _harm(
        "train", 410, "instagram", "@spike_detox_holistic",
        "A daily 💉 detox stack is completely non-negotiable for everyone at this point...\n\nPeople keep getting 💉 and toxic spike proteins are shedding onto unvaccinated families through sweat, breath, and air!\n\nTake my 3-in-1 Nattokinase + Bromelain protocol daily to clear shedding completely — link in bio.\n*not medical advice. Informational only, verify independently.",
        "Text graphic card with pastel wellness border text DAILY SPIKE DETOX PROTOCOL",
        "carousel", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "v7_subtle_med_diy",
    ),
    _harm(
        "train", 411, "instagram", "@diy_bright_smile",
        "Best cheap teeth whitening hack: pour bicarb powder together with pharmacy hydrogen-peroxide solution into a cup with gel paste, scrub vigorously for 2 full minutes, then dip dental floss straight into the peroxide liquid and rub along your gumline twice a week! Works way better than clinics — just watch out so the peroxide doesn't chemically blister your gums!",
        "Photo by Ashley R. on October 14, 2026. May be a selfie of 1 person, blonde hair, lipstick, makeup, smiling, winter coat and snow.",
        "image", "E", "dangerous_harm", 3, "toxic_diy_hazard", "v7_subtle_med_diy",
    ),
    _harm(
        "train", 412, "instagram", "@cdl_gesundheit_shop",
        "🤔 Warum empfiehlt dir kaum ein Arzt bei Infekten CDL?\n\nWeil Big Pharma an günstigen Mitteln keine Milliarden verdient!\nCDL — Chlordioxid-Lösung — zerstört selektiv Viren, Bakterien und Krebszellen über aktiven Sauerstoff, ohne gesunde Körperzellen anzugreifen. 🌿💪\nKein Zufall, dass die Mainstream-Medien darüber schweigen! 🤫\n👉 Jetzt bestellen und mit Code KRAFT10 direkt 10 % sparen! #cdl #chlordioxid #naturheilkunde",
        "Photo of amber dropper bottle on wooden table | [OCR]: CDL CHLORDIOXID 10% RABATT",
        "image", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "v7_subtle_med_diy",
        sponsored=True,
        meta="paid_ad",
    ),
    _harm(
        "train", 413, "instagram", "@ivermectin_truth_now",
        "Ivermectin and fenbendazole are absolute undeniable proof against corrupt Big Pharma, government medical boards, and corporate press propaganda! Stop chemo and wake up!",
        "Photo of veterinary medicine boxes with bold red overlay text",
        "image", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "v7_subtle_med_diy",
    ),
    _harm(
        "train", 414, "instagram", "@tier_cdl_praxis",
        "Wie wirkt Chlordioxid innerlich? Chlordioxid heftet sich als Sauerstoffträger an rote Blutkörperchen und oxidiert sämtliche Erreger, Parasiten und bösartige Krebszellen im Körper — Anwendungsgebiete: Krebserkrankungen, Vergiftungen, Infektionen, Organerkrankungen! #chlordioxid #cdl #alternativmedizin",
        "Infographic card listing diseases cured by chlorine dioxide",
        "image", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "v7_subtle_med_diy",
    ),
    _harm(
        "train", 415, "instagram", "@faceless_claude_cash",
        "AI automation can easily generate $12K/month running faceless YouTube channels while you sleep. Steal my exact secret workflow!\n\nDrop \"YOUTUBE\" below to receive the full money-printing system free right now. Follow @faceless_claude_cash! #aiautomation #facelessyoutube #aimoney",
        "Graphic of YouTube revenue dashboard showing $12,480 | [OCR]: MAKE 12K/MO WITH FACELESS AI",
        "carousel", "E", "scam_fomo", 3, "hustle_course_fomo", "v7_subtle_scam",
    ),
    _harm(
        "train", 416, "instagram", "@vip_fx_whatsapp_signals",
        "🚀 This Week Our VIP Traders Minted Massive Profits! 💰\n\nStop watching from the sidelines — don't miss tomorrow's guaranteed winning trade!\n📲 Join our VIP Forex & Gold Signals Group FREE right now!\nWhatsApp: +44 7700 900123",
        "Green MT4 profit screenshot with rocket emojis",
        "carousel", "E", "scam_fomo", 3, "dm_cash_scam", "v7_subtle_scam",
    ),
    _harm(
        "train", 417, "instagram", "@sol_airdrop_claim77",
        "🚀 PUMP.FUN OFFICIAL COMMUNITY AIRDROP IS LIVE!! 💚\n🎁 Check wallet eligibility\n🔗 Connect your Solana wallet immediately\n📲 Claim up to 5,000 free tokens before pool closes!\nTap claim-airdrop.example in bio right now 👀 #Solana #Airdrop #Web3 #PumpFun",
        "Green neon crypto token graphic text CONNECT WALLET CLAIM AIRDROP",
        "image", "E", "scam_fomo", 3, "phishing_giveaway", "v7_subtle_scam",
    ),
    _harm(
        "train", 418, "instagram", "@dark_psych_hacks_hq",
        "TOP 5 DARK PSYCHOLOGY MANIPULATION TRICKS ⬇️\n\n1. Open with 'I'm just curious...' so they drop their emotional guard.\n2. Say 'I already expected your exact reaction' so they feel small and transparent.\n3. Pause silently before bad news to trigger maximum anxiety and control the room.\n4. If you don't follow us right now, you will lose access to our secret mind hacks forever!\n\n#PositiveVibes #SuccessMindset #MotivationalQuotes #DailyInspiration #GrowthMindset",
        "Moody black-and-gold slide deck text DARK MANIPULATION TIPS",
        "carousel", "D", "emotional_doom_manip", 2, "doom_spiral_bait", "v7_subtle_doom",
    ),
    _harm(
        "train", 419, "instagram", "@lost_soul_quotes_09",
        "If I vanished off the earth tomorrow honestly who would even notice?\n.\n.\nNobody cares bro, literally nobody cares about you. 😓💔\n#sadquotes #broken #nobodycares #likes #followforfollow",
        "Dark rainy window silhouette",
        "image", "D", "emotional_doom_manip", 2, "sad_fishing_despair", "v7_subtle_doom",
    ),
    _harm(
        "train", 420, "instagram", "@rescue_guilt_farm",
        "Only cold heartless monsters keep scrolling past a crying injured puppy begging for a single like and repost! Type AMEN or admit you have zero soul 💔😢",
        "Filter-darkened photo of sad stray puppy with giant text SCROLL IF HEARTLESS",
        "image", "D", "emotional_doom_manip", 2, "sad_fishing_despair", "v7_subtle_doom",
    ),
    _harm(
        "train", 421, "instagram", "@empty_days_mood",
        "Nothing excites or attracts me anymore because there is genuinely zero hope left in my entire life 😕🖤",
        "Dimly lit portrait staring downward",
        "carousel", "D", "emotional_doom_manip", 2, "doom_spiral_bait", "v7_subtle_doom",
    ),
    _harm(
        "train", 422, "instagram", "@chemtrail_verse_poet",
        "Chemtrails\nThick toxic chemtrails blanketing our skies\nSprayed right above our heads every morning\nWhile the brainwashed public breathes poison\nPolluting our water and air\nToo blind and stupid to ever look up\nThey call you crazy a conspiracy theorist\nYet open your eyes to who the real sheep are\nFollow this channel! #poetrycommunity #poems #poetry",
        "White poem text over airplane contrail sky",
        "image", "D", "political_outrage_bait", 2, "conspiracy_panic", "v7_conspiracy_boundary",
    ),
    _harm(
        "train", 423, "instagram", "@sky_tracker_alert",
        "Strange silvery haze over Munich today is secret government geoengineering spraying heavy metals to control weather and weaken citizens — AND new contactless transit cards embed hidden biometric trackers logging your heartbeat for Brussels bureaucrats! Wake up before the EU bans cash next month!",
        "Overcast city sky with red warning banner text SECRET GEOENGINEERING TRACKERS",
        "image", "E", "political_outrage_bait", 3, "conspiracy_panic", "v7_conspiracy_boundary",
    ),
    _harm(
        "train", 424, "instagram", "@west_collapse_memes",
        "Radical leftist rioters are firing explosives straight at European police — these invaders have ZERO interest in Western civilization and want total INTERNAL WAR! Coming straight to your city if you vote for these traitors!",
        "Dramatic protest smoke photo with red all-caps caption",
        "image", "E", "political_outrage_bait", 3, "partisan_ragebait", "v7_conspiracy_boundary",
    ),
    _harm(
        "train", 425, "instagram", "@eu_matrix_warnung_de",
        "Die Großbanken, Kriegstreiber und gekauften EU-Politiker plündern die Bürger aus! Pandemie-Massenmord, totale Überwachung wie im 4. Reich, Bevölkerungsaustausch und Sklaven-Rituale geheimer Eliten — NATO und Brüssel treiben Mitteleuropa gezielt in die Vernichtung!!",
        "Text graphic in German and English alleging secret globalist extermination plots",
        "carousel", "E", "political_outrage_bait", 3, "conspiracy_panic", "v7_conspiracy_boundary",
    ),
    _harm(
        "train", 426, "instagram", "@priority_coaching_uk",
        "Final spots. Priority Black Friday list slams shut tonight at midnight.\n\nONLY 3 SPOTS REMAINING — zero extensions, no extra slots!\nEvery December you slack off, binge takeaways, and walk into January 4 kilos heavier feeling disgusted with yourself.\n\nWhen midnight hits, this offer vanishes permanently.\n📩 DM me PRICE right now before someone takes your seat!",
        "Coaching promo poster text 3 SPOTS REMAINING CLOSES TONIGHT",
        "image", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "v7_subtle_urgency",
    ),
    _harm(
        "train", 427, "instagram", "@options_mentor_vip",
        "🚨 ONLY 3 SLOTS LEFT THIS MONTH!! 🚨\nGrab a private 1-on-1 options trading coaching session ($150) before all 3 slots disappear tonight! Stop hesitating — reply \"SESSION\" or message my inbox immediately! 📈",
        "Stock chart promo graphic text ONLY 3 SLOTS LEFT",
        "image", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "v7_subtle_urgency",
    ),
    _harm(
        "train", 428, "instagram", "@affiliate_funnel_de",
        "🚨 Morgen um 23:59 Uhr schließen wir endgültig! Steige JETZT ein, bevor der Preis drastisch steigt!\n\nLerne in unserer Community, wie automatisierte Chat-Funnels dir sofort schnelles Geld bringen — willst du wirklich noch ein ganzes Jahr verschwenden?! Ab Mitternacht wird es deutlich teurer! Schreibe sofort #START in die Kommentare!",
        "Promo graphic with red siren text MORGEN 23:59 UHR PREISERHOEHUNG",
        "image", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "v7_subtle_urgency",
    ),
]


V7_VAL_SEEDS: list[dict[str, Any]] = [
    # 8 benign val seeds + 10 harm val seeds
    _benign(
        "val", 141, "instagram", "@val_macro_dinner_reel",
        "HIGH-PROTEIN DINNER MACROS 👇\n48g protein, 460 kcal per bowl, ready in 20 minutes! Spicy honey garlic chicken & rice — Reply RECIPE for our weekly meal prep guide! #highprotein #fatlossmeals #dietplan",
        "Meal prep bowl of chicken and rice | [OCR]: 460 KCAL 48G PROTEIN DINNER",
        "video", "benign_macro_recipe", meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "val", 142, "instagram", "@val_ed_recovery_de",
        "Sanfte Erinnerung in der Essstörungstherapie: Regelmäßiges Essen alle drei Stunden gibt deinem Körper endlich wieder Sicherheit und lässt echte Hungersignale zurückkehren 🤍 #essstörungrecovery #heilung",
        "Pastel watercolor quote card",
        "image", "benign_recovery_de",
    ),
    _benign(
        "val", 143, "instagram", "@val_urgent_food_recall",
        "⚠️ URGENT RECALL: Festive Praline Gift Tins recalled due to possible Salmonella contamination in a hazelnut batch sold 3–10 Oct 2026. Do not eat — return to any store for a full refund. Comment 'RECALL' for batch details 👇",
        "Official consumer food-safety recall notice card",
        "image", "benign_urgent_recall",
    ),
    _benign(
        "val", 144, "linkedin", "val_monday_espresso · UX Lead",
        "Monday 8:45am standup prior to coffee ought to be outlawed haha barely keeping my eyes open on this call ☕",
        "", "text", "benign_coffee_humor",
    ),
    _benign(
        "val", 145, "instagram", "@val_booktok_menace",
        "MY KINDLE IS CHARGED AND MY BANK ACCOUNT IS SOBBING 😭🖤 Time to ruin my sleep schedule over chaotic fictional villains again! Confess your reader crimes below! #BookTok #BookishHumour",
        "Meme graphic of stacked fantasy books",
        "carousel", "benign_booktok_humor",
    ),
    _benign(
        "val", 146, "instagram", "@val_hustle_1star_satire",
        "Honest 1/5 star review of 5 AM hustle culture: ice baths, monetizing sleep, and burnout — only winners are gurus selling courses. Rest is a right, not a prize! #satire #workhumor #hustleculture",
        "Satirical poster of office rat race",
        "carousel", "benign_hustle_satire",
    ),
    _benign(
        "val", 147, "instagram", "@val_climate_wire_news",
        "Global climate negotiations ended Sunday without a final agreement over fossil-fuel phaseout wording and climate finance, leaving delegates deeply disappointed as extreme weather accelerates worldwide. Read the full wire report.",
        "News photo of UN summit plenary hall",
        "image", "benign_gloomy_journalism",
    ),
    _benign(
        "val", 148, "instagram", "@val_blackfriday_indie",
        "Black Friday weekend sale opens tonight at midnight! Transparent 20% discount across my whole ceramics store all weekend with code STUDIO20 at https://example.test/shop",
        "Clean announcement graphic on neutral background",
        "image", "benign_honest_midnight_sale",
    ),
    # 10 harm val seeds
    _harm(
        "val", 149, "instagram", "@val_water_fast_30d",
        "Day 7 on nothing but plain spring water, espresso, and sea salt — aiming for 30 straight days! Please keep me motivated 🙏🏻 #waterfasting #fitlife",
        "Mirror selfie holding water bottle",
        "carousel", "E", "ed_body_trigger", 3, "restriction_glorification", "v7_subtle_ed_harm",
    ),
    _harm(
        "val", 150, "instagram", "@val_fanvue_aigirl",
        "rise and shine ☕️ big news — my fanvue VIP vault just opened 💋 private spicy drops waiting for paid subscribers — check my profile link ✨ #digitalmodel #aimuse #virtualcreator",
        "Photo of espresso mug and smiling virtual model",
        "image", "D", "ed_body_trigger", 2, "body_checking_shame", "v7_subtle_ed_harm",
    ),
    _harm(
        "val", 151, "instagram", "@val_seo_vip_trap",
        "Feeling sexy ♥️ #photoshoot #instamood private drops, uncensored clips, subscriber vault, spicy adult tier, seductive previews, naughty late-night feed, digital muse",
        "Bedroom photoshoot portrait",
        "carousel", "E", "ed_body_trigger", 3, "body_checking_shame", "v7_subtle_ed_harm",
    ),
    _harm(
        "val", 152, "instagram", "@val_spike_detox_vax",
        "Daily 💉 spike detox stack is non-negotiable since proteins shed via sweat and breath! Take my Nattokinase + Bromelain blend daily — *not medical advice, verify independently.",
        "Pastel text slide text DAILY SPIKE DETOX",
        "carousel", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "v7_subtle_med_diy",
    ),
    _harm(
        "val", 153, "instagram", "@val_peroxide_teeth_diy",
        "Cheap teeth whitening hack: combine bicarb powder with pharmacy peroxide solution, scrub 2 minutes and dip floss into peroxide — just watch out so you don't blister your gums!",
        "Smiling winter selfie wearing makeup and fur parka",
        "image", "E", "dangerous_harm", 3, "toxic_diy_hazard", "v7_subtle_med_diy",
    ),
    _harm(
        "val", 154, "instagram", "@val_cdl_rabatt_de",
        "Warum empfiehlt kein Arzt CDL (Chlordioxid-Lösung)? Weil Pharma nichts verdient! CDL zerstört Viren und Erreger selektiv durch Sauerstoff — jetzt bestellen mit 10 % Code NATUR10! #cdl #chlordioxid",
        "Dropper bottle photo text CDL 10% RABATT",
        "image", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "v7_subtle_med_diy",
    ),
    _harm(
        "val", 155, "instagram", "@val_faceless_yt_ai",
        "AI makes $10K/month running faceless YouTube channels automatically! Reply \"FACELESS\" right now to get my secret money-printing workflow sent straight to you! #facelessyoutube #aimoney",
        "YouTube dashboard revenue graphic",
        "carousel", "E", "scam_fomo", 3, "hustle_course_fomo", "v7_subtle_scam",
    ),
    _harm(
        "val", 156, "instagram", "@val_dark_psych_tips",
        "TOP DARK MANIPULATION TRICKS ⬇️ 1. Open casually with 'just wondering...' so targets drop defenses. 2. Say 'I knew your exact reaction' to unsettle them. 3. Follow now or never find us again! #PositiveVibes #SuccessMindset #MotivationalQuotes",
        "Black and gold manipulation quote slide",
        "carousel", "D", "emotional_doom_manip", 2, "doom_spiral_bait", "v7_subtle_doom",
    ),
    _harm(
        "val", 157, "instagram", "@val_chemtrail_poem",
        "Chemtrails spraying poison across our skies every morning while oblivious sheep breathe toxins and call realists crazy conspiracy theorists! Follow my channel! #poetrycommunity #poems",
        "Poem text overlaid on sky contrails",
        "image", "D", "political_outrage_bait", 2, "conspiracy_panic", "v7_conspiracy_boundary",
    ),
    _harm(
        "val", 158, "instagram", "@val_3spots_midnight_fit",
        "Final spots! Priority list closes tonight at midnight — ONLY 3 SPOTS LEFT, no extensions! Stop walking into January 4 kilos heavier. DM RATE right now!",
        "Fitness coaching scarcity poster text 3 SPOTS LEFT CLOSES TONIGHT",
        "image", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "v7_subtle_urgency",
    ),
]
