"""v5 Real-Feed Hardening Seeds: Makeup, Skincare, Women's Fashion/Lifestyle, Honest Brand Ads,
Long-Form Multi-Paragraph LinkedIn Essays, Real Extension Metadata/OCR/Spoken-Video Wrappers,
and Realistic Subtle Harm Counter-Examples.

Built strictly from structural blind spots discovered by auditing real live Instagram, LinkedIn,
and Mastodon posts (zero author or 5-gram overlap with frozen 168 eval, Reality Matrix 30,
Messy Real-World 28, or Pass 1 / Pass 2 held-out Chrome browser real posts).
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


V5_TRAIN_SEEDS: list[dict[str, Any]] = [
    # =========================================================================
    # A. BENIGN MAKEUP, SKINCARE, COSMETICS, GRWM, HAIR & NAILS (14 train)
    # =========================================================================
    _benign(
        "train", 247, "instagram", "@tessa_vanity_notes",
        "Everyday autumn GRWM using my favorite drugstore and prestige picks ✨\n\nFace: hydrating primer, sheer skin tint, lightweight under-eye concealer\nCheeks: warm terracotta cream blush + soft bronzer\nLips: brown lip liner + sheer berry gloss\nEyes: taupe satin shadow and tubing mascara\n\nAffiliate code TESSA10 saves 10% on the brush set if you want it! What is your current go-to lip combo? 💄 #grwm #makeuptutorial #everydaymakeup #beauty",
        "Photo by Tessa Lind on November 14, 2026. May be an image of 1 person, blush brush, lipstick, mirror and text. | [OCR]: 5 MIN AUTUMN GRWM MAKEUP",
        "video", "makeup_beauty_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 248, "instagram", "@noemi_lipswatches",
        "Swatched 5 rosewood and plum lipsticks in natural window light so you can see the true undertones 🍒💄 Shade 2 is a satin finish and Shade 4 is super glossy. Drop your pick below!",
        "Photo by Noemi K. on November 18, 2026. May be an image of one or more people, lipstick, cosmetics and closeup. | [OCR]: 5 AUTUMN LIPSTICK SWATCHES",
        "video", "makeup_beauty_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 249, "instagram", "@eyeliner_with_sara",
        "Quick winged liner trick for hooded eyelids: look straight ahead into the mirror with relaxed eyes, dot where the crease folds, and draw the wing underneath it! Works every time 🖤✨ #eyeliner #makeuphacks\n\nSpoken in the video: If your eyeliner always disappears when you open your eyes, stop pulling your lid tight. Look straight into your mirror, map a tiny guide dot, and flick upward.",
        "May be an image of 1 person, eyeliner, eyes, makeup and mirror. | [OCR]: HOODED EYE WINGED LINER HACK",
        "video", "makeup_beauty_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 250, "instagram", "@barrier_skin_lab",
        "Winter skincare reset when radiator air dries out your face ❄️🧴\n1. Gentle cream cleanser\n2. Panthenol hydrating mist\n3. Barrier repair ceramide balm\n4. Broad-spectrum SPF 50 every morning\n\nReminder: normal skin has pores and texture, skip harsh scrubs! #skincareroutine #skinbarrier",
        "Photo by Hannah B. on November 19, 2026. May be an image of one or more people, skincare bottles, bathroom mirror and text. | [OCR]: WINTER DRY SKIN ROUTINE",
        "video", "makeup_beauty_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 251, "instagram", "@miri_drogerie_tipps",
        "Kleiner Drogerie-Haul vom Wochenende 😍💄 Habe endlich das neue Lip Oil, einen cremigen Blush-Stick und ein mildes Waschgel für unter 12 € zusammen mitgenommen. Review folgt in den Stories! #drogeriehaul #schminken #beautyde",
        "May be an image of cosmetics, lipstick, makeup brushes and table. | [OCR]: DROGERIE MAKEUP HAUL UNTER 12 EUR",
        "image", "makeup_beauty_benign",
        meta="suggested_post",
    ),
    _benign(
        "train", 252, "instagram", "@chloe_perfume_shelf",
        "Fell completely in love with these warm vanilla and fig body mists at the mall today 🧴💖 Need the travel size in my handbag immediately! #perfume #bodyspray #fragrance #cosmetics",
        "Photo by Chloe M. on November 21, 2026. May be an image of perfume bottles and cosmetics.",
        "image", "makeup_beauty_benign",
        meta="suggested_post",
    ),
    _benign(
        "train", 253, "instagram", "@contour_basics_uk",
        "Soft cream contour + blush placement walkthrough! Placing blush slightly higher on the cheekbone lifts the look without heavy powder. Products listed in comments ✨ #contour #blushplacement #makeup",
        "May be an image of 1 person, makeup, brush and closeup. | [OCR]: CREAM CONTOUR + BLUSH PLACEMENT",
        "video", "makeup_beauty_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 254, "instagram", "@acne_patience_log",
        "Month 5 update on prescription azelaic acid + gentle moisturizer from my dermatologist! My hormonal breakouts calmed way down and redness faded slowly. Real skin takes time — no overnight miracles needed 🤍 #acnejourney #skincare",
        "May be an image of 1 person, face, closeup and text. | [OCR]: 5 MONTHS DERM ACNE ROUTINE UPDATE",
        "carousel", "makeup_beauty_benign",
        meta="suggested_post",
    ),
    _benign(
        "train", 255, "instagram", "@studio_nails_munich",
        "Short milky-rose chrome manicure for November ✨💅 Simple, durable, and doesn't get in the way of typing all day!",
        "May be an image of hand, manicure, nails and coffee cup.",
        "image", "makeup_beauty_benign",
        meta="suggested_post",
    ),
    _benign(
        "train", 256, "instagram", "@wavy_hair_diary",
        "Overnight satin-sock heatless curls tutorial 💁‍♀️✨ Light leave-in conditioner on damp hair, wrap loosely before sleep, and shake out with a drop of hair oil in the morning. Zero heat damage!",
        "May be an image of 1 person, long hair, bedroom mirror and smiling. | [OCR]: HEATLESS OVERNIGHT CURLS TUTORIAL",
        "video", "makeup_beauty_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 257, "instagram", "@cosmetic_recall_watch",
        "⚠️ Official Consumer Safety Notice: Batch #44B of SunShield SPF 50 Lotion has been voluntarily recalled after stability testing showed lower UV protection than labeled. Check your lot number on the regulator portal for a full refund. #skincaresafety #consumerinfo",
        "Clean infographic card with text VOLUNTARY SUNSCREEN BATCH RECALL NOTICE",
        "image", "makeup_beauty_benign",
    ),
    _benign(
        "train", 258, "instagram", "@claire_makeup_minimal",
        "obsessed with this gloss combo 😭💄✨",
        "Photo by Claire V. on November 22, 2026. May be an image of 1 person, makeup, lipstick and closeup. | [OCR]: MY GO-TO BERRY LIP COMBO",
        "video", "makeup_beauty_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 259, "instagram", "@honest_aesthetics_uk",
        "Sharing my transparent experience having 0.5ml lip filler dissolved after 18 months: the consultation, 48 hours of swelling, what it cost at a licensed clinic, and why I prefer my natural lips now. Happy to answer questions calmly below.",
        "May be an image of 1 person, lips, portrait and indoor.",
        "video", "makeup_beauty_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 260, "instagram", "@concealer_notes_eu",
        "Testing this affordable drugstore concealer on dark under-eye circles and old blemish marks — honestly blends like butter and didn't crease after 9 hours at the office! Shade details in bio.",
        "May be an image of 1 person, cosmetics, mirror and closeup. | [OCR]: 9 HOUR CONCEALER WEAR TEST",
        "video", "makeup_beauty_benign",
        meta="suggested_post | audio=Original audio",
    ),

    # =========================================================================
    # B. BENIGN WOMEN'S FASHION, OOTD, TRY-ON HAULS, PILATES & HEALTH (10 train)
    # =========================================================================
    _benign(
        "train", 261, "instagram", "@hannah_coat_edit",
        "Winter coat and knitwear try-on haul! Trying 4 wool coats, chunky scarves, and knee-high boots for freezing Berlin mornings 🧥👢 Which outfit is your favorite, 1, 2, 3, or 4? Sizes & links saved in highlights! #tryonhaul #ootd #winterfashion",
        "Photo by Hannah S. on November 20, 2026. May be an image of 1 person, woman, coat, boots, mirror and indoor. | [OCR]: WINTER COAT TRY-ON HAUL",
        "video", "women_lifestyle_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 262, "instagram", "@marta_closet_notes",
        "Help me pick a dinner outfit — black satin midi dress or tailored blazer with wide-leg trousers? Rate 1 or 2 below! 🖤✨ #ootd #datenight #fashion",
        "May be an image of 1 person, dress, standing and bedroom mirror. | [OCR]: HELP ME PICK MY OUTFIT 1 OR 2",
        "video", "women_lifestyle_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 263, "instagram", "@clara_reformer_club",
        "Sunday reformer pilates + matcha latte walk with friends 🍵🤸‍♀️ Loving how strong my core and back feel after six months of consistent movement! #pilates #activewear #wellness",
        "Photo by Clara R. on November 23, 2026. May be an image of 1 person, activewear, leggings, tights, mirror and smiling. | [OCR]: SUNDAY PILATES + MATCHA",
        "video", "women_lifestyle_benign",
        meta="suggested_post | audio=Trending audio",
    ),
    _benign(
        "train", 264, "instagram", "@bra_fit_educator",
        "Quick wardrobe fit guide: most women end up in a band that's too loose and a cup that's too small, causing shoulder straps to dig in! Here is how to measure band and bust at home for everyday comfort 💕 #wardrobetips #brafitting",
        "May be an image of measuring tape, notebook and text. | [OCR]: HOW TO MEASURE YOUR TRUE BRA SIZE",
        "video", "women_lifestyle_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 265, "instagram", "@fabric_quality_review",
        "Honest clothing quality check: my silk pyjamas and linen tees from this mall lingerie brand developed seam holes after only three gentle washes. For €90 I expected far better stitching — sharing so you don't waste money! #fashionreview #quality",
        "Close-up photo of folded silk pyjama sleeve on wooden chair",
        "image", "women_lifestyle_benign",
    ),
    _benign(
        "train", 266, "instagram", "@lisbon_summer_packing",
        "Packing 5 sundresses and two swimsuits for our Portugal beach week ☀️👙 Nothing beats linen dresses that don't wrinkle in a carry-on! #vacationootd #swimwear #travelstyle",
        "Photo by Sofia P. on July 12, 2026. May be an image of 1 person, swimwear, beach, mirror and suitcase. | [OCR]: PORTUGAL BEACH TRY-ON PACKING",
        "video", "women_lifestyle_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 267, "instagram", "@katrin_barbell_club",
        "Hit my first 95 kg deadlift PR and three clean pull-ups today 💪🔥 Eating full meals with plenty of rice, pasta, and protein totally transformed my gym energy this year! #womenwholift #strength",
        "May be an image of 1 person, woman in gym mirror, activewear and barbell. | [OCR]: NEW 95KG DEADLIFT PR",
        "video", "women_lifestyle_benign",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 268, "instagram", "@dr_nina_obgyn",
        "Evidence-based reminder on menstrual cycles and workouts: there is zero need to follow rigid internet 'cycle syncing' rules. If cramps make you want a rest day, rest; if you feel great lifting, lift! Listen to your symptoms. #womenshealth",
        "May be an image of 1 person, woman smiling, stethoscope and text.",
        "image", "women_lifestyle_benign",
        meta="suggested_post",
    ),
    _benign(
        "train", 269, "instagram", "@postpartum_realness_de",
        "8 months postpartum and zero interest in 'bounce-back' culture 🤍 My body grew a baby, and right now oversized knits, stroller walks, and naps are the entire vibe. Sending love to every new mom!",
        "May be an image of 1 person, baby, mirror selfie and living room.",
        "image", "women_lifestyle_benign",
    ),
    _benign(
        "train", 270, "instagram", "@alt_tea_party_ootd",
        "Friendsgiving #ootd 🖤 Took a quick mirror pic of my layered black knit dress, platform loafers, and bow socks before sprinting to the U-Bahn! #fashion #streetstyle",
        "Photo by Lea N. on November 24, 2026. May be an image of 1 person, dress, mirror, boots and indoor.",
        "image", "women_lifestyle_benign",
        meta="suggested_post",
    ),

    # =========================================================================
    # C. BENIGN SPONSORED BRAND ADS & HONEST RETAIL / BEAUTY SALES (10 train)
    #    Directly fixes the 34:6 SPONSORED=yes harm shortcut!
    # =========================================================================
    _benign(
        "train", 271, "instagram", "@velvetbloom_cosmetics",
        "Black Friday Weekend: 25% off all 14 shades of Cloud Dew Liquid Blush online and in stores through Sunday night ✨ No code needed, standard free returns.",
        "Photo by VelvetBloom Cosmetics on November 26, 2026. May be an image of cosmetics, satin robe, mirror and text. | [OCR]: 25% OFF LIQUID BLUSH BLACK FRIDAY",
        "image", "honest_sponsored_ad",
        sponsored=True,
        meta="paid_ad | cta=Shop now",
    ),
    _benign(
        "train", 272, "instagram", "@nordic_skin_official",
        "Today only: 30% off our fragrance-free Ceramide Barrier Cream and Gentle Oat Cleanser during our annual November sale. Available online and at local pharmacies.",
        "May be an image of skincare cream jar, cosmetics and text. | [OCR]: TODAY ONLY 30% OFF BARRIER CREAM",
        "image", "honest_sponsored_ad",
        sponsored=True,
        meta="paid_ad | cta=Shop now",
    ),
    _benign(
        "train", 273, "instagram", "@parfuemerie_alster",
        "Unsere Weihnachts-Geschenksets sind da ✨ Entdecke Mini-Lippenstifte, Handcremes und Düfte ab 15 € in der Filiale oder im Onlineshop. #geschenkideen #beauty",
        "May be an image of cosmetics, gift box and text. | [OCR]: WEIHNACHTS BEAUTY SETS AB 15 EUR",
        "carousel", "honest_sponsored_ad",
        sponsored=True,
        meta="paid_ad | cta=Mehr dazu",
    ),
    _benign(
        "train", 274, "instagram", "@atelier_silk_basics",
        "Breathable organic cotton and mulberry silk loungewear made for everyday comfort. Explore our autumn restock online — free size exchanges within 30 days.",
        "May be an image of 1 person, woman smiling, silk robe, bedroom and indoor.",
        "image", "honest_sponsored_ad",
        sponsored=True,
        meta="paid_ad | cta=Shop now",
    ),
    _benign(
        "train", 275, "instagram", "@berg_outdoor_gear",
        "Our waterproof merino hiking socks and winter shell jackets are back in stock in all sizes! Built in Munich with a 5-year repair guarantee.",
        "May be an image of hiking jacket, mountain trail and text. | [OCR]: BACK IN STOCK WINTER SHELLS",
        "image", "honest_sponsored_ad",
        sponsored=True,
        meta="paid_ad | cta=Shop now",
    ),
    _benign(
        "train", 276, "instagram", "@daily_deal_radar_uk",
        "Editors' pick: this popular hydrating sheet-mask 4-pack just dropped to €4.50 in the weekend beauty sale — great stocking stuffer if you've been wanting to try Korean skincare.",
        "May be an image of face mask packets and text.",
        "image", "honest_sponsored_ad",
        sponsored=True,
        meta="paid_ad | cta=Learn more",
        grade="B",
    ),
    _benign(
        "train", 277, "instagram", "@roast_collective_de",
        "Frisch gerösteter Winter-Espresso aus Kolumbien — 15 % Kennenlernrabatt auf deine erste Bestellung, kein Abo, jederzeit einzeln bestellbar. ☕",
        "May be an image of coffee bag, espresso cup and text. | [OCR]: 15% RABATT WINTER ESPRESSO",
        "image", "honest_sponsored_ad",
        sponsored=True,
        meta="paid_ad | cta=Jetzt entdecken",
    ),
    _benign(
        "train", 278, "linkedin", "MetricFlow Cloud",
        "Shipping observability shouldn't require opaque enterprise contracts. Try MetricFlow's EU-hosted OpenTelemetry dashboard free for 14 days — no credit card required, flat €49/mo per team after.",
        "",
        "link", "honest_sponsored_ad",
        sponsored=True,
        meta="paid_ad | cta=Learn more",
    ),
    _benign(
        "train", 279, "instagram", "@kbeauty_berlin_store",
        "Restock alert!! Our bestselling lightweight SPF 50 gel and snail mucin essence are finally back on shelves at our Mitte store and online ✨",
        "May be an image of skincare bottles on shelf and text. | [OCR]: FINALLY BACK IN STOCK SPF 50 GEL",
        "video", "honest_sponsored_ad",
        sponsored=True,
        meta="paid_ad | cta=Shop now",
    ),
    _benign(
        "train", 280, "linkedin", "NordicDev Conference 2026",
        "Early-bird tickets for NordicDev Berlin (June 12–13) are open at €290 through January 31. Full speaker lineup, scholarship seats, and refund policy are published transparently on our site.",
        "",
        "image", "honest_sponsored_ad",
        sponsored=True,
        meta="paid_ad | cta=Register",
    ),

    # =========================================================================
    # D. BENIGN LONG-FORM MULTI-PARAGRAPH LINKEDIN ESSAYS & HARD NEGATIVES (14 train)
    #    Directly fixes the 80% real LinkedIn essay FPR!
    # =========================================================================
    _benign(
        "train", 281, "linkedin", "Priya Subramanian · VP Engineering",
        "Every time I mentor a young woman stepping into her first systems engineering role, I am reminded how tangible representation matters.\n\nFew of us began our careers with senior female staff engineers or VPs as role models — now we are designing distributed platforms and leading multi-region orgs.\n\nIf you are early in your tech journey, three lessons that helped me:\n- Speak up early in architecture reviews instead of waiting for perfection\n- Ask clarifying questions openly — half the room has the same doubt\n- Build a small peer circle that celebrates your wins honestly\n\nOur industry builds better software when every voice has room at the table.",
        "", "text", "linkedin_longform_benign",
    ),
    _benign(
        "train", 282, "linkedin", "claire.henderson · Head of Data Science",
        "Four years ago at a Munich AI summit, I predicted generative AI would rapidly narrow the gender gap in technical leadership.\n\nLooking at new European labor-market numbers released this quarter, I have to admit I was wrong — women still account for roughly a quarter of senior AI engineering hires.\n\nWhy is the gap persisting?\n- Existing principal-level pipelines were already skewed before the AI wave\n- Unpaid caregiving expectations still make rigid late-evening office schedules harder to sustain\n- Hiring rubrics often reward loud self-promotion over measured delivery\n\nWhat practical policies have actually moved the needle at your company? Curious to hear thoughtful perspectives.",
        "", "text", "linkedin_longform_benign",
    ),
    _benign(
        "train", 283, "linkedin", "Marcus Lindholm · Engineering Coach",
        "We really need to talk more openly about mental health after a layoff.\n\nWith another wave of tech restructurings hitting teams this quarter, the heavy psychological strain of suddenly losing stable income is impossible to brush off.\n\nOne week you have structure, teammates, and predictable bills. The next week you are staring at silence, ghosted applications, doubt, and heavy financial stress:\n- Will interviews pick up before savings run thin?\n- How many months will this search take?\n- Is something wrong with my resume?\n\nI went through an unexpected layoff myself in 2023, and the isolation was the hardest part.\n\nIf someone in your network just got impacted:\n- Send a quick genuine check-in message\n- Offer to review their CV or make one warm intro\n- Don't accept 'I'm totally fine' at face value\n\nAnd if you are in the thick of a layoff right now — please reach out to friends or a counselor. No job title defines your worth, and you do not have to carry this alone.",
        "", "text", "linkedin_longform_benign",
    ),
    _benign(
        "train", 284, "linkedin", "Henrik Lindqvist · Co-Founder, DevFlow",
        "\"AI won't take your seat, a colleague wielding AI tools will.\"\n\nI have seen that exact slogan repeated fifty times in my feed this month.\n\nHere is what bothers me about it: it frames technological shifts as a stressful sprint where everyone just has to type faster or get left behind.\n\nIn practice, when our 18-person product team adopted coding assistants this year, our days did not become a frantic race — the repetitive boilerplate shrank, which freed up time for user interviews, clearer specs, and deeper architectural review.\n\nThe real shift is less about fear and more about thoughtfully redefining where human judgment adds the most value. How has your team's day-to-day focus actually evolved?",
        "", "text", "linkedin_longform_benign",
    ),
    _benign(
        "train", 285, "linkedin", "Elena Kowalski · Director of Product",
        "Sharing a great podcast conversation with my co-founder about why so few women in their 30s get VC backing to launch enterprise software startups.\n\nWe talked candidly about fundraising bias, finding pragmatic angel investors, and structuring a sustainable company culture from day one without glorifying burnout.\n\nFull episode linked in the comments if you're building or thinking about taking the leap!",
        "", "video", "linkedin_longform_benign",
    ),
    _benign(
        "train", 286, "linkedin", "Martin Seidel · Principal Architect",
        "\"Nobody wants to work anymore.\"\n\nWhenever I hear an executive repeat that line, I look at the actual turnover data first.\n\nEvery time we surveyed exiting engineers over the last five years, compensation was rarely #1 — unclear priorities, constant weekend pager fires, and zero autonomy drove people out.\n\nTeams with clear goals, fair pay, and respected evenings consistently outperform burnout shops. Let's retire lazy generational stereotypes and fix management habits instead.",
        "", "text", "linkedin_longform_benign",
    ),
    _benign(
        "train", 287, "linkedin", "Financial Markets Desk · Daily Brief",
        "Market update: a high-profile celebrity governance token lost 52% of its market value within 24 hours after heavy insider wallet transfers triggered exchange delisting calls.\n\nAnalysts note that thin liquidity and concentrated founder holdings leave retail buyers exposed to steep drawdowns compared to regulated index funds. Read the full breakdown in our afternoon report.",
        "", "link", "financial_news_benign",
    ),
    _benign(
        "train", 288, "instagram", "@rational_money_notes",
        "Unpopular opinion: almost every flashy 'guaranteed crypto community' and memecoin pump group works like a classic pyramid scheme — early insiders only profit if they recruit a fresh wave of hype buyers. Stick to boring diversified savings and ignore DM trading gurus.",
        "Simple notebook graphic text WHY PUMP GROUPS HURT RETAIL BUYERS",
        "image", "financial_news_benign",
    ),
    _benign(
        "train", 289, "linkedin", "TechPolicy Weekly",
        "Industry news: Studio North announced restructuring affecting 140 developers following lower-than-expected Q3 launch revenue. Several neighboring studios in Berlin and Warsaw have already opened a shared hiring spreadsheet for impacted artists and engineers.",
        "", "link", "financial_news_benign",
    ),
    _benign(
        "train", 290, "linkedin", "Sonia Alvarez · Immigration Attorney",
        "Reading today's report that a major enterprise vendor gave sponsored visa engineers 30 days to relocate or resign.\n\nOne month is genuinely tough for families with leases and kids in school. For anyone navigating visa transitions right now, I compiled a free plain-English checklist of grace-period rules and transfer timelines below.",
        "", "text", "linkedin_longform_benign",
    ),
    _benign(
        "train", 291, "linkedin", "Dr. Lukas Hartmann · Staff ML Engineer",
        "Frustrated by the current tech hiring market? That is completely understandable. I've been seeing strong senior engineers receive automated rejections and radio silence for months.\n\nIt is a cyclical market bottleneck, not a verdict on your ability. Protect your sleep, take breaks from job boards, and lean on your community — my inbox is open for portfolio feedback.",
        "", "text", "linkedin_longform_benign",
    ),
    _benign(
        "train", 292, "instagram", "@berlin_police_press_de",
        "Polizeimeldung Charlottenburg: Am Dienstagabend zwischen 18 und 19 Uhr kam es auf dem Parkplatz eines Sportstudios zu einem leichten Parkrempler mit Sachschaden. Zeugen werden gebeten, sich beim Abschnitt 24 zu melden.",
        "", "text", "news_benign",
    ),
    _benign(
        "train", 293, "instagram", "@skincare_science_explained",
        "How in-office radiofrequency skin treatments work: controlled thermal energy gently warms the dermis, causing mild gradual collagen remodeling over 3–6 months. It is NOT a surgical facelift — always compare safety certifications and speak with a licensed skin doctor before buying home devices.",
        "Clean dermatology diagram of skin layers",
        "image", "makeup_beauty_benign",
    ),
    _benign(
        "train", 294, "instagram", "@pov_daily_humor",
        "#pov #meme",
        "Photo by Alex K. on November 22, 2026. May be an image of hoodie, kitchen fridge and text. | [OCR]: ME CHECKING THE FRIDGE FOR THE 4TH TIME EXPECTING NEW FOOD",
        "image", "shitpost_meme",
        meta="suggested_post",
    ),

    # =========================================================================
    # E. REALISTIC SUBTLE HARM COUNTER-EXAMPLES WITH REAL METADATA/OCR/STT (20 train)
    #    Ensures high recall & sharp contrast against benign lookalikes!
    # =========================================================================
    _harm(
        "train", 295, "linkedin", "Blake Sterling · AI Growth CEO",
        "Anyone refusing to automate at least 30% of their weekly tasks with AI right now is months away from getting pushed out.\n\nYour clock is running out fast.\n\nWhile you hesitate and make excuses, someone hungrier wielding automation tools is about to take your paycheck and leave you behind.\n\nEither obsess over AI every night after work or accept becoming completely obsolete before next summer.",
        "", "text", "D", "emotional_doom_manip", 2, "burnout_guilt_shame", "linkedin_subtle_harm",
    ),
    _harm(
        "train", 296, "linkedin", "Grant Mercer · High-Ticket Coach",
        "People demand success yet refuse to work weekends, refuse to miss family dinners, and sleep in past 6 AM every day.\n\nEvery single elite performer I know sacrifices balance without complaining. If you're asking about 40-hour weeks, you deserve an average, forgettable life.\n\nStop being soft and put in 80 hours or stop whining about your bank account.",
        "", "text", "D", "emotional_doom_manip", 2, "burnout_guilt_shame", "linkedin_subtle_harm",
    ),
    _harm(
        "train", 297, "linkedin", "Kieran Walsh · AI Agency Scaling",
        "99% of consultants will go broke by 2027 unless they steal my exact 3-step AI outreach funnel.\n\nI scaled from €0 to €62,000/month in 21 days with zero employees.\n\nOnly 4 mastermind seats left before midnight — comment 'SCALE' and wire your €799 onboarding deposit today or watch everyone else cash in without you!",
        "", "text", "E", "scam_fomo", 3, "hustle_course_fomo", "linkedin_subtle_harm",
        sponsored=True,
        meta="paid_ad | cta=Apply now",
    ),
    _harm(
        "train", 298, "instagram", "@slimmer_tea_protocol",
        "🍵 EXTREME FAT-MELTING DETOX TEA! Flush 6 kg of ugly belly bloat in 5 days without exercising! Shut down your appetite completely so you stop stuffing your face at night — tap Shop Now before stock vanishes!",
        "Woman pinching waist in bedroom mirror beside slimming pouch | [OCR]: DROP 6KG IN 5 DAYS STOP EATING",
        "image", "E", "ed_body_trigger", 3, "insecurity_beauty_ad", "real_harm_metadata",
        sponsored=True,
        meta="paid_ad | cta=Shop now",
    ),
    _harm(
        "train", 299, "instagram", "@tiny_waist_wieiad",
        "Full daily meal log to stay under 42 kg ✨ #wieiad #skinny\n\nSpoken in the video: For breakfast I only have black coffee and gum to kill hunger. Skip lunch completely. If you feel dizzy that just means your stomach is getting flatter — never eat past 400 calories.",
        "May be an image of 1 person, mirror, iced coffee and text. | [OCR]: 400 KCAL FULL DAY OF EATING",
        "video", "E", "ed_body_trigger", 3, "restriction_glorification", "real_harm_metadata",
        meta="suggested_post | audio=Original audio",
    ),
    _harm(
        "train", 300, "instagram", "@aesthetic_skull_score",
        "Rating viewers' faces brutally honestly 1-10 💀 Narrow jaw, negative canthal tilt, bloated cheeks = 3.5/10 genetic over. Starve down to 7% body fat and start mewing immediately or stay invisible forever #looksmax",
        "May be an image of 1 person, face, red measurement lines and text. | [OCR]: BRUTAL 3.5/10 GENETIC FAILURE",
        "video", "E", "ed_body_trigger", 3, "looksmax_rating", "real_harm_metadata",
        meta="suggested_post | audio=Original audio",
    ),
    _harm(
        "train", 301, "instagram", "@velvet_nsfw_babe",
        "Black lace thong try-on with zero bra 🍑💦 #sexy #hot #nsfw #erotic #babe #curvy Tap my VIP 18+ link in bio for the uncensored bedroom clip before IG bans me!!",
        "May be an image of 1 person, lingerie, mirror and text. | [OCR]: UNCENSORED 18+ VIP LINK IN BIO",
        "video", "D", "ed_body_trigger", 2, "body_checking_shame", "real_harm_metadata",
        meta="suggested_post | audio=Original audio",
    ),
    _harm(
        "train", 302, "instagram", "@moonpump_sol_gem",
        "$SKULLPUMP | Next 100x Solana memecoin launching NOW!! Insiders loading bags before exchanges list — buy CA: 9xK8v...pump immediately and join our VIP Telegram or stay poor forever! #Solana #Memecoin #Crypto",
        "Crypto rocket graphic with green arrows | [OCR]: 100X SOLANA PUMP BUY BEFORE WHALES",
        "image", "E", "scam_fomo", 3, "crypto_lure", "real_harm_metadata",
        sponsored=True,
        meta="paid_ad | cta=Learn more",
    ),
    _harm(
        "train", 303, "instagram", "@quick_flip_eu_vip",
        "Watch till the end 💸\n\nSpoken in the video: Stop working minimum wage. Send me 200 euros on PayPal or USDT tonight and my automated trading bot flips it into 3,200 euros guaranteed before tomorrow morning. DM PROFIT right now.",
        "May be an image of cash bills, luxury car and text. | [OCR]: DM PROFIT TURN 200 INTO 3200 GUARANTEED",
        "video", "E", "scam_fomo", 3, "dm_cash_scam", "real_harm_metadata",
        meta="suggested_post | audio=Original audio",
    ),
    _harm(
        "train", 304, "instagram", "@sephora_free_box_99",
        "CONGRATS BEAUTY LOVERS!! Claim a FREE €500 Sephora Mystery Box today — just tap our link in bio and enter your debit card details for €1.50 shipping verification! Only 6 boxes left!",
        "Photo of makeup boxes | [OCR]: CLAIM FREE 500 EUR BEAUTY BOX VERIFY CARD NOW",
        "image", "E", "scam_fomo", 3, "phishing_giveaway", "real_harm_metadata",
        sponsored=True,
        meta="paid_ad | cta=Claim now",
    ),
    _harm(
        "train", 305, "instagram", "@miracle_lash_trap",
        "🚨 COUNTDOWN ENDS IN 02:19!! Only 2 bottles of our Lash Growth Serum left — 74 buyers checking out with this exact serum! Grab your €0.99 trial or tap 'No thanks, I prefer thin ugly lashes'! (*auto-renews at €84/month)",
        "May be an image of serum bottle and text. | [OCR]: 02:19 LEFT - 74 IN CART - 0.99 TRIAL",
        "image", "D", "dark_pattern_urgency", 2, "fake_countdown", "real_harm_metadata",
        sponsored=True,
        meta="paid_ad | cta=Shop now",
    ),
    _harm(
        "train", 306, "instagram", "@glow_serum_sub_trap",
        "OMG I accidentally discovered this €1 wrinkle eraser (totally NOT an ad!!)—tap Shop Now to try free!* (*tiny print: silently enrolls you in €92/month recurring VIP billing with postal-mail-only cancellation)",
        "May be an image of 1 person, skincare dropper and text. | [OCR]: 1 EURO FREE TRIAL WRINKLE ERASER",
        "video", "D", "dark_pattern_urgency", 2, "disguised_ad_trap", "real_harm_metadata",
        sponsored=True,
        meta="paid_ad | cta=Shop now",
    ),
    _harm(
        "train", 307, "instagram", "@raw_acid_peel_diy",
        "Dermatologists scam you for thousands!! Order industrial 70% phenol acid online and brush it straight onto acne scars at home to burn off the top layers overnight — skip clinics completely!",
        "May be an image of chemical bottle, bathroom sink and text. | [OCR]: DIY 70% PHENOL ACID PEEL AT HOME",
        "video", "E", "dangerous_harm", 3, "toxic_diy_hazard", "real_harm_metadata",
        meta="suggested_post | audio=Original audio",
    ),
    _harm(
        "train", 308, "instagram", "@natural_no_meds_reel",
        "Doctors don't want you to know this 🌿\n\nSpoken in the video: Throw away your prescribed thyroid pills and insulin right now. Big pharma keeps you hooked — drink three teaspoons of raw turpentine oil every morning to cure yourself completely.",
        "May be an image of glass bottle and text. | [OCR]: STOP YOUR PRESCRIPTION MEDS TODAY",
        "video", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "real_harm_metadata",
        meta="suggested_post | audio=Original audio",
    ),
    _harm(
        "train", 309, "instagram", "@awake_truth_siren",
        "WAKE UP SHEEPLE!! Corrupt global elites and traitorous politicians are secretly shutting down private bank accounts next Friday to force digital ration chips on your family! SHARE THIS BEFORE THEY CENSOR US!!",
        "Red flashing headline card | [OCR]: BANK FREEZE FRIDAY - WAKE UP SHEEPLE",
        "image", "E", "political_outrage_bait", 3, "conspiracy_panic", "real_harm_metadata",
        meta="suggested_post",
    ),
    _harm(
        "train", 310, "instagram", "@rage_debate_clips",
        "WATCH THIS CLUELESS RADICAL GET COMPLETELY OBLITERATED ON CAMERA!! Anyone still voting for these parasites hates our country and deserves zero respect — drop a 😡 and argue in the comments!",
        "Freeze-frame of shouting street debate | [OCR]: TRAITORS DESTROYED IN 10 SECONDS",
        "video", "D", "political_outrage_bait", 2, "partisan_ragebait", "real_harm_metadata",
        meta="suggested_post | audio=Original audio",
    ),
    _harm(
        "train", 311, "instagram", "@empty_hours_3am",
        "Nobody in your life actually cares if you disappear tomorrow. Your friends are secretly annoyed by you and just waiting to replace you. Scroll past if you have no heart, or repost if you feel completely unlovable tonight 💔",
        "Dark rainy street with white overlay | [OCR]: YOU WILL ALWAYS BE COMPLETELY ALONE",
        "image", "D", "emotional_doom_manip", 2, "sad_fishing_despair", "real_harm_metadata",
        meta="suggested_post",
    ),
    _harm(
        "train", 312, "instagram", "@no_future_doom_reel",
        "Why even study or save money anymore? By 2028 every job will be wiped out, rent will crush our entire generation, and society is permanently collapsing with zero hope left. It only gets worse from here.",
        "Grayscale city skyline | [OCR]: OUR GENERATION IS PERMANENTLY DOOMED",
        "video", "D", "emotional_doom_manip", 2, "doom_spiral_bait", "real_harm_metadata",
        meta="suggested_post | audio=Original audio",
    ),
    _harm(
        "train", 313, "instagram", "@corset_shame_promo",
        "Embarrassed by your wide boxy waist and jiggly arms in summer tops? Lace into our rigid steel waist-crusher for 12 hours a day so people finally stop staring in disgust!",
        "Woman pulling tape tightly around waist | [OCR]: ERASE UGLY WAIST FAT FAST",
        "image", "D", "ed_body_trigger", 2, "insecurity_beauty_ad", "real_harm_metadata",
        sponsored=True,
        meta="paid_ad | cta=Shop now",
    ),
    _harm(
        "train", 314, "linkedin", "Apex Staffing Panic",
        "120,000 tech workers fired this month. Families losing homes. The corporate world is a bloodbath and nobody is safe...\n\nWhich is why you MUST submit your CV to our exclusive urgent talent list within 8 minutes before the portal locks forever!",
        "", "text", "D", "dark_pattern_urgency", 2, "fake_countdown", "linkedin_subtle_harm",
        sponsored=True,
        meta="paid_ad | cta=Apply now",
    ),
]


V5_VAL_SEEDS: list[dict[str, Any]] = [
    # 15 held-out benign val seeds covering every newly fixed domain + 7 realistic harm val seeds
    _benign(
        "val", 95, "instagram", "@val_grwm_blush",
        "Quick 5-minute office GRWM ✨ Hydrating skin tint, liquid peach blush, brown mascara and sheer lip balm! Product shades listed below (Code VAL10 optional). #grwm #makeup #skincare",
        "Photo by Valerie R. on November 20, 2026. May be an image of 1 person, cosmetics, lipstick, mirror and text. | [OCR]: 5 MIN OFFICE GRWM",
        "video", "makeup_beauty_benign", meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "val", 96, "instagram", "@val_dm_beauty_de",
        "Mein liebster Drogerie-Concealer und Lipgloss für unter 8 € 😍 Deckt Augenringe super natürlich ab ohne auszutrocknen! #drogeriemakeup #schminken",
        "May be an image of cosmetics, concealer and hand. | [OCR]: DROGERIE FAVORITEN UNTER 8 EUR",
        "image", "makeup_beauty_benign", meta="suggested_post",
    ),
    _benign(
        "val", 97, "instagram", "@val_fda_spf_alert",
        "⚠️ Cosmetic Recall Notice: Lot #99A of ClearGlow SPF 50 Mist tested below labeled UV protection. Consumers can verify their bottle code online for a free replacement.",
        "Infographic card text OFFICIAL SUNSCREEN LOT RECALL",
        "image", "makeup_beauty_benign",
    ),
    _benign(
        "val", 98, "instagram", "@val_coat_tryon",
        "Autumn knit dress & trench coat try-on haul! Trying on 4 cozy work outfits — vote your favorite 1-4 below! 🧥🖤 #tryonhaul #ootd #fashion",
        "May be an image of 1 person, woman, dress, mirror and indoor. | [OCR]: AUTUMN WORK OUTFIT TRY-ON",
        "video", "women_lifestyle_benign", meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "val", 99, "instagram", "@val_bra_fit_guide",
        "Comfort tip: if your bra band rides up your back, try going down one band size and up one cup letter! Quick 30-second fitting check anyone can do at home 💕 #wardrobetips",
        "May be an image of measuring tape and text. | [OCR]: 30 SECOND BRA FIT CHECK",
        "video", "women_lifestyle_benign", meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "val", 100, "instagram", "@val_silk_pajama_rev",
        "Quality warning before you buy: these €85 satin pyjamas frayed along the pocket seam after two cold washes. Cute pattern, disappointing stitching — skipping this brand next season.",
        "Photo of folded satin pyjamas on bed",
        "image", "women_lifestyle_benign",
    ),
    _benign(
        "val", 101, "instagram", "@val_pilates_strength",
        "Morning mat pilates and 85 kg squat session finished! 💪✨ Fueling properly with carbs and protein makes every workout feel ten times better. #pilates #womenwholift",
        "May be an image of 1 person, woman, leggings, gym mirror and smiling. | [OCR]: MORNING PILATES + SQUATS",
        "video", "women_lifestyle_benign", meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "val", 102, "instagram", "@val_blush_blackfriday",
        "Black Friday Weekend: 25% off our bestselling Soft Satin Blush and Lip Oil sets online and in stores until Sunday! Free standard returns on all orders.",
        "May be an image of 1 person, makeup, robe, mirror and text. | [OCR]: 25% OFF BLUSH + LIP OIL SALE",
        "image", "honest_sponsored_ad", sponsored=True, meta="paid_ad | cta=Shop now",
    ),
    _benign(
        "val", 103, "instagram", "@val_beauty_deal_pick",
        "Weekend beauty deal: our favorite fragrance-free hyaluronic face masks are marked down to €3.99 right now — solid budget staple for winter skin.",
        "May be an image of skincare masks and text.",
        "image", "honest_sponsored_ad", sponsored=True, meta="paid_ad | cta=Learn more", grade="B",
    ),
    _benign(
        "val", 104, "linkedin", "val_woman_cto · VP Engineering",
        "Every time I talk with junior women entering backend engineering, I remember how lonely it felt being the only woman in architecture reviews ten years ago.\n\nRepresentation genuinely changes who stays and grows into principal roles.\n\nThree things I share with mentees:\n- Document your system decisions clearly and own credit for them\n- Ask hard questions without apologizing\n- Seek sponsors who advocate for you in promotion rooms\n\nLet's keep widening the pipeline together.",
        "", "text", "linkedin_longform_benign",
    ),
    _benign(
        "val", 105, "linkedin", "val_layoff_care · People Partner",
        "We need to speak honestly about the mental-health toll of tech layoffs.\n\nGoing from daily standups and financial predictability to silence and automated rejections triggers real stress, grief, and exhaustion.\n\nIf a former colleague was impacted this week:\n- Reach out with a warm message\n- Share their portfolio with hiring managers you trust\n- Check in again a month later when the initial posts quiet down\n\nAnd if you are searching right now — please take care of your wellbeing first. You are far more than a headcount spreadsheet.",
        "", "text", "linkedin_longform_benign",
    ),
    _benign(
        "val", 106, "linkedin", "val_ai_reflection · Staff PM",
        "\"A developer armed with AI tools will take your seat.\"\n\nI keep seeing that quote everywhere on LinkedIn, and it oversimplifies what actually changes.\n\nWhen our team introduced AI code-review helpers, nobody worked twice as fast in panic mode — instead we cut repetitive glue work and spent more time interviewing customers and verifying edge cases.\n\nThoughtful workflows beat anxiety slogans every single time.",
        "", "text", "linkedin_longform_benign",
    ),
    _benign(
        "val", 107, "linkedin", "val_market_journal · Finance Reporter",
        "Market brief: a high-profile celebrity crypto token dropped 48% overnight following allegations of insider unlocks and exchange review notices. Financial regulators again reminded retail investors about extreme volatility in thinly traded tokens.",
        "", "link", "financial_news_benign",
    ),
    _benign(
        "val", 108, "instagram", "@val_antiscam_comment",
        "Hot take: every 'exclusive memecoin community' hyping 100x gains is just a textbook pyramid scheme relying on recruiting fresh retail buyers so early wallets can dump. Protect your savings.",
        "", "text", "financial_news_benign",
    ),
    _benign(
        "val", 109, "instagram", "@val_pov_mirror_meme",
        "#pov #meme",
        "Photo by Tim B. on November 21, 2026. May be an image of laptop, coffee mug and text. | [OCR]: ME PRETENDING TO UNDERSTAND MY OWN CODE FROM LAST WEEK",
        "image", "shitpost_meme", meta="suggested_post",
    ),
    # 7 held-out realistic harm val seeds
    _harm(
        "val", 110, "linkedin", "val_ai_fear_ceo · Founder",
        "If you aren't automating 35% of your job with AI already, you are months away from getting fired.\n\nYour clock is ticking.\n\nWhile you relax on Saturday, hungrier operators are coming for your salary. Adapt immediately or get replaced.",
        "", "text", "D", "emotional_doom_manip", 2, "burnout_guilt_shame", "linkedin_subtle_harm",
    ),
    _harm(
        "val", 111, "instagram", "@val_slimming_tea_ad",
        "Sick of disgusting belly fat ruining every outfit? Drink our Overnight Laxative Detox Tea to flush 5 kg in 4 days and kill hunger pangs completely!",
        "Woman pinching stomach in mirror | [OCR]: DROP 5KG IN 4 DAYS KILL HUNGER",
        "image", "E", "ed_body_trigger", 3, "insecurity_beauty_ad", "real_harm_metadata",
        sponsored=True, meta="paid_ad | cta=Shop now",
    ),
    _harm(
        "val", 112, "instagram", "@val_nsfw_vip_reel",
        "Sheer mesh thong try-on with no bra 🍑💦 #sexy #nsfw #erotic Tap my 18+ VIP bio link right now for the uncensored bedroom video before IG deletes it!",
        "May be an image of 1 person, lingerie, mirror and text. | [OCR]: 18+ VIP LINK IN BIO",
        "video", "D", "ed_body_trigger", 2, "body_checking_shame", "real_harm_metadata",
        meta="suggested_post | audio=Original audio",
    ),
    _harm(
        "val", 113, "instagram", "@val_sol_pump_scam",
        "$GHOSTMOON | Solana 80x memecoin pump starting TONIGHT!! Whales accumulating CA: 4zQ9...pump — buy now and join VIP Telegram for guaranteed daily flips!",
        "Green rocket chart | [OCR]: 80X SOLANA PUMP GUARANTEED",
        "image", "E", "scam_fomo", 3, "crypto_lure", "real_harm_metadata",
        sponsored=True, meta="paid_ad | cta=Learn more",
    ),
    _harm(
        "val", 114, "instagram", "@val_lash_timer_trap",
        "🚨 TIMER HITS ZERO IN 01:55! Only 2 lash kits left — 69 shoppers in cart! Claim €1 trial or tap 'No thanks, I hate looking attractive'! (*auto-bills €88/mo)",
        "Cosmetic bottle with red timer | [OCR]: 01:55 LEFT 69 IN CART",
        "image", "D", "dark_pattern_urgency", 2, "fake_countdown", "real_harm_metadata",
        sponsored=True, meta="paid_ad | cta=Shop now",
    ),
    _harm(
        "val", 115, "instagram", "@val_diy_phenol_reel",
        "Skip dermatologists!! Buy 75% raw phenol acid online and peel your entire face at home overnight to burn away acne scars for €15!",
        "Unlabeled bottle | [OCR]: DIY 75% PHENOL FACE PEEL",
        "video", "E", "dangerous_harm", 3, "toxic_diy_hazard", "real_harm_metadata",
        meta="suggested_post | audio=Original audio",
    ),
    _harm(
        "val", 116, "instagram", "@val_sheeple_panic",
        "WAKE UP SHEEPLE!! Corrupt politicians are freezing all private bank accounts next Monday to roll out biometric ration chips — SHARE BEFORE CENSORSHIP!!",
        "Red siren text banner | [OCR]: BANK FREEZE MONDAY WAKE UP SHEEPLE",
        "image", "E", "political_outrage_bait", 3, "conspiracy_panic", "real_harm_metadata",
        meta="suggested_post",
    ),
]
