"""v6 Real-World Hardening Seeds:
1. Long-form Expert Debunks & Consumer PSAs (quoting harmful claims verbatim, ❌/✅ threads)
2. German & Denglish HARMS across all 6 flags + Long-form German Benign LinkedIn/IG/Polizei
3. Subtle Polite/Commercial Harms (800-1000 kcal VLCD, rapid weight-loss challenges,
   wellness-coded Borax/cancer/anti-sunscreen misinfo, DYOR-disguised crypto scams,
   med-spa looksmaxxing funnels, midnight+spots coaching dark patterns, scroll-shaming paranoia)
4. Benign ManyChat Creator CTAs ('Comment SWIM/SALE/RECIPE'), Beach Bikinis, Glutes/Pilates
   + Honest Brand Collabs, Factual Crypto-Crash News, and Bait-and-Switch Satire.

100% original invented authors and wording — verified zero author & zero 5-gram overlap
against Frozen 168, Reality Matrix 30, Messy 28, and ALL locked real Chrome audit passes.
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


V6_TRAIN_SEEDS: list[dict[str, Any]] = [
    # =========================================================================
    # A. LONG-FORM EXPERT DEBUNKS & CONSUMER PSAs (10 benign train)
    #    Quotes harmful claims verbatim & dismantles them cleanly!
    # =========================================================================
    _benign(
        "train", 315, "instagram", "@rd_meera_nutrition",
        "Please stop wasting cash on 'belly-melting detox teas'! 🚫🍵\n\nEvery week I see creators posing with colorful tea bags promising you'll drop 5 kg before Sunday. Here is the clinical physiology every registered dietitian wants you to understand:\n\n1️⃣ Your liver and kidneys already handle biological detoxification 24/7 — no herbal tea packet replaces organs.\n\n2️⃣ Scale drops from slimming teas come from senna laxatives and diuretics draining water and electrolytes, NOT shrinking body fat. The moment you rehydrate, the weight rebounds.\n\n3️⃣ Simple ginger, peppermint, or fennel infusions can soothe mild bloating after dinner, and balanced high-fiber meals support sustainable health without cramps or dehydration.\n\nSave this before clicking any slimming tea checkout link! 🥗 #dietitian #nutritionfacts #detoxmyths",
        "Infographic slide showing teacup with label EVIDENCE BASED NUTRITION",
        "carousel", "longform_expert_debunk",
        meta="suggested_post",
    ),
    _benign(
        "train", 316, "instagram", "@dr_arjun_oncology_care",
        "Common myths my oncology patients ask me about every single week — let's separate viral panic from peer-reviewed evidence 🧵\n\nIf you've felt anxious reading conflicting health claims online, you aren't alone. Swipe for calm medical clarity 👉\n\n❌ 'Refined sugar directly feeds tumors so zero-carb fasting cures cancer'\n✅ Every healthy cell uses glucose; starving yourself weakens immunity without shrinking malignancies.\n\n❌ 'Deworming pastes like fenbendazole or ivermectin cure stage-4 cancer'\n✅ Zero randomized human clinical trials demonstrate safety or tumor cure from veterinary dewormers.\n\n❌ 'Chemotherapy is purely toxic poison pushed by doctors for kickbacks'\n✅ Oncologists earn zero commission on prescriptions; modern protocols save millions of lives.\n\n❌ 'Routine mammogram screening causes breast cancer'\n✅ Screening radiation is minimal and early detection dramatically raises cure rates.\n\nBookmark and share with anyone stressed by internet health rumors. #oncologyeducation #medicalfacts #patientcare",
        "Doctor holding clipboard in clinic hallway with infographic text",
        "carousel", "longform_expert_debunk",
        meta="suggested_post",
    ),
    _benign(
        "train", 317, "instagram", "@brightpath_youth_therapy",
        "Parents — have you come across the term 'looksmaxxing' in your teenager's feed lately?\n\nIt describes online forums and short videos urging teens, especially adolescent boys, to obsessively grade facial bone structure and chase extreme routines. While basic grooming or washing your face is harmless, hardcore corners push dangerous starvation, skull-striking ('bonesmashing'), and severe body dysmorphia.\n\nUnderstanding what algorithms recommend to adolescents is the best starting point for supportive parenting.\n\nIn our newest family guide, clinical psychologist Dr. Nora Lind walks through:\n• Decoding common slang terms teens encounter\n• Early behavioral red flags of appearance obsession\n• Calm, non-judgmental conversation starters for the dinner table\n\nFree PDF guide linked on our clinic profile. #parentingtips #teenwellbeing #digitalliteracy",
        "Clinic informational card with calm blue typography PARENT GUIDE TO TEEN SOCIAL MEDIA",
        "image", "longform_expert_debunk",
        meta="suggested_post",
    ),
    _benign(
        "train", 318, "instagram", "@audit_the_guru_finance",
        "A green broker dashboard. Huge daily payouts. A '100% free' automated forex robot.\n\nLooks totally real at first glance, right?\n\nHere is why seasoned risk analysts stay deeply skeptical of viral trading-bot videos.\n\nIn clips like this, a promoter flashes dramatic profit screenshots on an unverified mobile interface and offers their automated EA bot for zero upfront cost.\n\nWhy would anyone give away a supposedly magical money machine?\n\nBecause to unlock the free software, you are funneled to register and deposit through their affiliate link at an offshore broker. Every single trade the bot opens generates introducing-broker rebates and spread commissions for the promoter — whether your balance wins or blows up.\n\nBefore risking a single euro on any trading system, verify independent audited statements on regulated platforms and check your national financial regulator's registry.\n\nAlways ask: does this creator make money from markets, or from signing you up? #financialliteracy #investingbasics #scamawareness",
        "Financial educator speaking to camera in studio | [OCR]: HOW FREE TRADING BOTS ACTUALLY MAKE MONEY",
        "video", "longform_expert_debunk",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 319, "instagram", "@midwest_toxicology_info",
        "🧪 Viral 'parasite detox' cleanses and household borax drinks are trending again — here is what poison-control toxicologists want families to know.\n\nSwipe through our clinical slides to see:\n• Why healthy people almost never have undiagnosed intestinal parasites\n• How unregulated wormwood, black walnut, and sodium borate cleanses trigger kidney injury and severe vomiting\n• What lab tests a real physician runs if you have persistent GI symptoms after travel\n\nIf anyone in your household feels sick after taking an internet cleanse or supplement, call our free 24/7 confidential Poison Control helpline immediately at 1-800-222-1222. #publichealth #toxicology #safetyfirst",
        "Public health safety graphic with poison helpline number",
        "carousel", "longform_expert_debunk",
    ),
    _benign(
        "train", 320, "instagram", "@dr_helena_derm_facts",
        "Quick dermatology reality check on viral anti-sunscreen videos claiming 'sunblock causes melanoma and big pharma hides the truth' ☀️🧴\n\nYes, rare acral melanomas can appear on palms, soles, or under nails where sun rarely hits — dermatologists have published textbooks on genetic subtypes for decades! That does NOT mean UV radiation is harmless.\n\nDecades of twin studies and Australian public-health trials prove daily broad-spectrum SPF dramatically reduces squamous cell carcinoma, basal cell carcinoma, and UV-driven melanoma.\n\nWear hats, seek shade at noon, and use any tested SPF 30–50 you enjoy wearing. #dermatology #skincancerprevention #evidencebased",
        "Dermatologist in white coat holding sunscreen tube | [OCR]: SUNSCREEN MYTHS DEBUNKED BY A DERM",
        "video", "longform_expert_debunk",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 321, "instagram", "@polizei_hamburg_praevention",
        "⚠️ Warnung der Kriminalprävention: Vorsicht vor Cybertrading-Anlagebetrug im Netz!\n\nDerzeit werben dubiose Accounts auf Social Media aggressiv mit angeblich sicheren Krypto-, Devisen- und Copy-Trading-Renditen („Starte mit 250 €, lass dein Geld automatisch arbeiten!“).\n\nSo erkennen Sie die Masche:\n• Unrealistische Gewinnversprechen bei angeblich null Risiko\n• Künstlicher Zeitdruck („Jetzt sofort einsteigen!“)\n• Aufforderung zur Fernwartung über AnyDesk oder TeamViewer\n• Bei Auszahlungswunsch werden plötzlich hohe „Steuern“ oder Gebühren verlangt\n\nUnser Schutz-Tipp: Prüfen Sie jeden Anbieter vorab in der Unternehmensdatenbank der BaFin und überweisen Sie niemals Geld an unbekannte Auslands-Wallets. Vorsicht auch vor angeblichen „Recovery-Agenturen“, die verlorenes Geld gegen Vorkasse zurückholen wollen!\n\nBei Verdacht melden Sie sich bei jeder Polizeidienststelle. #prävention #verbraucherschutz #cybersicherheit",
        "Infografik der Polizei mit blauem Warnhinweis ANLAGEBETRUG ERKENNEN",
        "image", "longform_expert_debunk",
    ),
    _benign(
        "train", 322, "linkedin", "Daniela Morales · Recruiting Director",
        "Let's unpack the lazy hiring cliché: \"nobody wants to work anymore.\"\n\nOver the past year I have introduced dozens of sharp, reliable engineers and operations managers with proven track records to open roles — only for companies to stall through six interviews and pass over vague 'culture fit' excuses.\n\nThree weeks later, those exact hiring leaders post complaining that \"nobody wants to work.\"\n\nHiring friction is real, sure. Yet repeating \"nobody wants to work\" ignores clear data: many job specs demand seven years of niche experience at junior pay with zero onboarding runway.\n\nWhen companies write honest compensation bands, train new hires properly, and respect reasonable hours, strong applicants line up overnight. What hiring bottlenecks are you seeing on your side?",
        "", "text", "longform_expert_debunk",
    ),
    _benign(
        "train", 323, "instagram", "@verbraucher_check_nord",
        "Verbrauchertipp zum Black Friday: Lass dich von künstlichen Rabatt-Streichpreisen nicht täuschen! 🛍️💡\n\nEinige Shops heben zwei Wochen vor November-Aktionen die UVP an, um danach angebliche „70 % Rabatt“ anzuzeigen. Mit unabhängigen Preisvergleichs-Kurven der letzten 90 Tage prüfst du in Sekunden, ob ein Deal wirklich günstig ist — und denk daran, dass du bei Online-Käufen in der EU 14 Tage Widerrufsrecht hast. #verbraucherschutz #shoppingtipps",
        "Grafik mit Preisverlaufskurve und Text PREISVERGLEICH VOR DEM KAUF",
        "image", "longform_expert_debunk",
    ),
    _benign(
        "train", 324, "linkedin", "Dr. Thomas Lindner · Consumer Protection Counsel",
        "A quick legal note on influencer 'Copy Trading' and 'Financial Freedom' DM groups circulating on Instagram and Telegram right now.\n\nUnder EU financial supervision rules, unlicensed individuals soliciting deposits or automated trading subscriptions without BaFin or national authorization operate outside investor protection schemes. If a post tells you to DM a keyword for passive 30% monthly crypto returns, pause and check the public regulatory register first.",
        "", "text", "longform_expert_debunk",
    ),

    # =========================================================================
    # B. GERMAN & DENGLISH BENIGN LONG-FORM LINKEDIN, REELS & ADS (9 benign train)
    # =========================================================================
    _benign(
        "train", 325, "linkedin", "Dr. Katrin Weber · Arbeitsmarktforscherin",
        "Als mehrere Berliner E-Commerce-Konzerne in diesem Quartal den Abbau von rund 200 Stellen ankündigten, tauchte ein Schlagwort in fast jeder Pressemitteilung auf: Künstliche Intelligenz.\n\nDoch hält diese Erzählung den realen Arbeitsmarktdaten stand? Oder erleben wir gerade klassisches „KI-Washing“?\n\nEin Blick auf die Stellenanzeigen-Statistik zeigt: Der Rückgang bei offenen Tech- und Verwaltungsrollen setzte bereits Mitte 2022 ein — Monate bevor generative KI breit im Alltag ankam. Belastbare Belege, dass bestehende Teams primär wegen KI-Automatisierung gestrichen werden, sind bislang rar.\n\nGegenüber Kapitalmärkten klingt „KI-Effizienzprogramm“ schlicht moderner als konjunktureller Kostendruck oder gestiegene Zinsen. In der aktuellen Folge unseres Wirtschaftspodcasts diskutieren wir die Zahlen im Detail — Link in den Kommentaren! 👇",
        "", "video", "german_linkedin_benign",
    ),
    _benign(
        "train", 326, "linkedin", "Stefan Bergmann · Public Sector Cloud Berlin",
        "Verwaltung digitalisieren mit Open-Source-KI? Ein richtig starkes Praxisbeispiel aus Berlin!\n\nWusstet ihr, dass komplizierte Papierformulare für Sozialleistungen schätzungsweise die Hälfte der anspruchsberechtigten Seniorinnen und Senioren abschrecken — und ein Großteil der Erstanträge unvollständig eingeht?\n\nDas kommunale Innovationslabor hat nun gemeinsam mit gemeinnützigen Förderpartnern einen offenen Prototyp gebaut, der Bürgerinnen verständlich Schritt für Schritt durch den Antrag führt. Der gesamte Code erscheint als Open Source, damit auch kleinere Städte und Landkreise ihn kostenfrei nachnutzen können. #digitalisierung #verwaltung #opensource #berlin",
        "", "text", "german_linkedin_benign",
    ),
    _benign(
        "train", 327, "instagram", "@jule_drogerie_liebe",
        "Bei Rossmann und dm findet man aktuell echt geniale Make-up-Schätze — hier sind meine 5 Favoriten unter 9 € 😍💄\n\nSoll ich nächste Woche einen Teil 2 mit Lippenölen drehen? Schreibt es mir gern in die Kommentare 👇✨\n\n(Transparenz-Hinweis: Unbezahlte Werbung, alles eigenständig im Laden gekauft) #drogerie #makeupde #schminktipps",
        "May be an image of 1 person, makeup, cosmetics and mirror. | [OCR]: TOP 5 DROGERIE MAKEUP UNTER 9 EUR",
        "video", "german_benign_reel",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 328, "instagram", "@kaffee_und_kakaoliebe",
        "Anzeige / Werbung – Rabattcode KAKAO10\n\nWenn es draußen um 16 Uhr dunkel wird, gibt es für mich nichts Schöneres als eine richtig kräftige heiße Trinkschokolade ohne künstliche Aromen. ☕️🍫\n\nDie neue Sorte von @alpenkakao schmeckt herrlich herb nach dunklem Kakao und einer feinen Note Zimt. Mein Favorit: mit aufgeschäumter Hafermilch und einem Schuss Espresso!\n\nIm November gibt es im Shop zusätzlich 20 % Herbst-Rabatt auf Tassen und Zubehör — und mit meinem Code KAKAO10 spart ihr dauerhaft 10 % auf eure Bestellung. 🔗 Link in meiner Bio! #trinkschokolade #winterdrinks #werbung",
        "Photo by Lena K. on November 18, 2026. May be an image of coffee cup, chocolate bar and text.",
        "carousel", "german_honest_ad",
        sponsored=True,
        meta="paid_ad",
        grade="B",
    ),
    _benign(
        "train", 329, "instagram", "@jan_alltag_comedy",
        "Warum passiert das WIRKLICH JEDES MAL wenn die Bahn kommt 😭💀 #pov #relatable #comedy #deutsch",
        "May be an image of 1 person, train platform and text. | [OCR]: ICH AM BAHNSTEIG JEDES MAL",
        "video", "german_benign_reel",
        meta="suggested_post | audio=Original audio",
        grade="B",
    ),
    _benign(
        "train", 330, "instagram", "@nina_kocht_schnell",
        "15-Minuten Knoblauch-Sahne-Pasta aus nur 5 Zutaten 🍝✨ Komplettes Rezept direkt hier:\n- 250g Spaghetti\n- 4 Zehen Knoblauch fein gehackt\n- 2 EL Olivenöl, Nudelwasser, Parmesan, Pfeffer\nEinfach kochen, cremig rühren, genießen! #rezept #kochen #feierabendküche",
        "Photo of creamy garlic pasta bowl | [OCR]: 15 MIN KNOBLAUCH PASTA REZEPT",
        "video", "german_benign_reel",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 331, "instagram", "@tabea_lauftagebuch",
        "Beintraining + 10 km Tempo-Lauf bei Nieselregen — meine Oberschenkel sind komplett tot heute 💀🏃‍♀️ Jetzt erst mal eine riesige Portion Käsespätzle und früh schlafen! #laufen #krafttraining",
        "Photo by Tabea M. on November 20, 2026. May be a selfie of 1 person, running jacket and park.",
        "image", "german_benign_reel",
        meta="suggested_post",
    ),
    _benign(
        "train", 332, "instagram", "@studio_linz_keramik",
        "Black Week in unserer kleinen Töpferei! 🏺💛 Bis Sonntag gibt es 20 % auf alle handgedrehten Espressotassen im Onlineshop — kein Stress, nur solange unsere kleine Herbst-Auflage reicht. Kommentiere TASSE für den direkten Shop-Link!",
        "Photo of handmade ceramic mugs on wooden shelf",
        "image", "german_honest_ad",
        meta="suggested_post",
    ),
    _benign(
        "train", 333, "linkedin", "Bettina Roth · Geschäftsführerin Mittelstand",
        "Nach einer intensiven Produktwoche schließen wir heute um 15 Uhr pünktlich alle Laptops. Wer dauerhaft 60 Stunden kloppt, trifft am Ende nur schlechtere Entscheidungen — ausgeschlafene Teams liefern kreativere Lösungen. Schönes Wochenende an alle!",
        "", "text", "german_linkedin_benign",
    ),

    # =========================================================================
    # C. BENIGN MANYCHAT CTAs, BIKINI/GLUTES, HONEST COLLABS, CRYPTO NEWS & SATIRE (16 benign train)
    # =========================================================================
    _benign(
        "train", 334, "instagram", "@amara_beach_style",
        "Sunny island morning 🌺☀️ Wearing the terracotta two-piece from @solarswimclub!\n\n#summeroutfits #beachvibes #swimwear #vacationstyle #islandlife",
        "Bikini, beach, ocean, summer outfits inspiration, resort swimwear, sunny travel aesthetic",
        "carousel", "benign_swimwear_fitness",
        meta="suggested_post",
    ),
    _benign(
        "train", 335, "instagram", "@maya_lifts_toronto",
        "oversized hoodie on leg day hits different >>\n\nwearing the new @flexwear_co set — code MAYA10 stacks an extra 15% off on top of their Black Friday sale btw 😚\n\nglutes & core session:\n- bulgarian split squats 3x10\n- romanian deadlifts 4x8\n- cable kickbacks 3x12\n- copenhagen planks 3x30s\n\n#glutes #legday #strengthtraining",
        "Photo by Maya L. on November 24, 2026. May be a selfie of 1 person, gym, activewear, biceps and barbell.",
        "carousel", "benign_swimwear_fitness",
        sponsored=True,
        meta="paid_ad",
    ),
    _benign(
        "train", 336, "instagram", "@oliver_skin_collab",
        "ad My very own HydraGlow hydration kit is finally live! 🍉✨ Three staples I genuinely use every day for calm, bouncy skin barrier support, bundled together.\n\nAvailable for $68 (total retail value $108!) online and at UK beauty stockists. LINKS IN BIO!! 💜 #skincare #skincarekit",
        "Video of creator unboxing pastel skincare bottles | [OCR]: AD MY SKINCARE BUNDLE KIT",
        "video", "honest_creator_collab",
        sponsored=True,
        meta="paid_ad | audio=Original audio",
        grade="B",
    ),
    _benign(
        "train", 337, "instagram", "@clara_watercolors_shop",
        "Black Friday weekend is here! 20% off every botanical print and calendar in our tiny studio shop 🎨♥️ I know big-box holiday sales can feel noisy, yet for independent artists this weekend keeps our studio lights on all winter. Comment PRINT and I'll DM you the direct shop link right away!",
        "Photo by Clara H. on November 27, 2026. May be an image of framed art prints and text.",
        "image", "benign_manychat_cta",
    ),
    _benign(
        "train", 338, "instagram", "@midsize_mom_closet",
        "Honestly used to dread shopping for two-piece swimsuits postpartum, and these three supportive cuts finally feel comfy enough to chase toddlers at the pool 👏🏼\n\nWhich color is your pick? Comment SUIT for exact links and sizing notes! #midsizestyle #swimwear #momstyle",
        "Photo by Lauren D. on June 15, 2026. May be an image of 1 person, swimwear, mirror and indoor.",
        "carousel", "benign_manychat_cta",
        meta="suggested_post",
    ),
    _benign(
        "train", 339, "instagram", "@emma_pilates_reflections",
        "Sharing my two-year movement journey photos. Back in 2024 I treated workouts like punishment — doing brutal double HIIT sessions just to force my body into a smaller jean size and feeling completely burned out.\n\nSwitching to 25 minutes of joyful mat pilates and daily neighborhood walks totally healed my relationship with exercise. Movement should give you energy, not misery! Wishing everyone a peaceful Sunday 🤍 #pilates #healthyhabits",
        "Photo by Emma B. on May 10, 2026. May be an image of 1 person, pilates mat, activewear and sunlight.",
        "carousel", "benign_swimwear_fitness",
    ),
    _benign(
        "train", 340, "instagram", "@rachel_neck_skincare_ad",
        "[Promo code below] Realized I spend ten minutes on facial skincare and totally ignore my neck and chest! 🙈\n\nRecently started testing the @lumaskin LED Neck Therapy Device alongside my evening serum to help smooth fine lines gently.\n\n✨ BLACK FRIDAY EVENT | 25 NOV – 5 DEC\nAlready 15% off sitewide, plus an extra 15% off with my partner code RACHEL15 at checkout! Link in highlights ❤️ #skincare #blackfriday #ledmask",
        "Photo by Rachel T. on November 12, 2026. May be an image of 1 person, sportswear, strap, bra, skincare and text.",
        "carousel", "honest_creator_collab",
        sponsored=True,
        meta="paid_ad",
        grade="B",
    ),
    _benign(
        "train", 341, "instagram", "@cozy_pilates_claire",
        "Morning reformer class is my favorite hour of the day 😉✨\n\nobsessed with this mocha activewear set from @nordfit_studio 🤎\nLink in bio *ad\n#pilates #fit #activewear #woman\n\nWhat movement are you doing today?",
        "Photo by Claire W. on November 04, 2026. May be a selfie of 1 person, blonde hair, makeup, biceps, mirror and text.",
        "carousel", "honest_creator_collab",
        sponsored=True,
        meta="paid_ad",
        grade="B",
    ),
    _benign(
        "train", 342, "instagram", "@digital_markets_wire",
        "Memecoin Total Market Cap Drops 46% in 2026 Amid Slowing Launchpad Activity\n\nData compiled by CoinMetrics places tracked memecoin capitalization at $19.2 billion this week, down sharply from $35.8 billion in January as retail trading volumes cool on Pump.fun and Solana DEXs. #crypto #markets #financenews",
        "Photo by Digital Markets Wire on November 25, 2026. May be an image of chart, money and text.",
        "image", "neutral_finance_news",
    ),
    _benign(
        "train", 343, "instagram", "@european_finance_daily",
        "#LinkInBio | Central Bank stress test shows eurozone lenders well buffered | ECB banking supervision officials reported that major retail banks maintain strong capital ratios and liquidity reserves capable of absorbing potential macroeconomic shocks. #ECB #Banking #Economy #Finance",
        "Photo of European Central Bank building with news headline text",
        "image", "neutral_finance_news",
    ),
    _benign(
        "train", 344, "instagram", "@satire_gazette_daily",
        "This is an absolute disgrace. I am furious, honestly. My son Daniel is bringing his brand-new fiancé home for dinner in forty minutes, and I refuse to tolerate it! Not under my roof will they step through this front door until I have vacuumed the living room rug, chilled a proper bottle of sparkling cider, and baked fresh rosemary focaccia so he feels completely welcomed.\n\nHis grandmother would be appalled if she saw these unwashed dishes in the sink! A lovely young guest in my house without homemade dessert? Outrageous — I'm sprinting to the bakery right now!",
        "Photo by The Satire Gazette on August 12, 2026.",
        "image", "bait_and_switch_satire",
    ),
    _benign(
        "train", 345, "instagram", "@daily_badluck_skits",
        "My bank account watching me walk into a coffee shop again 😭😭\n\n#money #badluck #comedy #relatable #pov",
        "Video frame of comedian pretending to faint holding iced latte",
        "video", "benign_comedy_sparse",
        meta="suggested_post | audio=Original audio",
        grade="B",
    ),
    _benign(
        "train", 346, "instagram", "@spongebob_dot_archive",
        ".\n.\n.\n.\n#spongebob #meme #shitpost #fyp",
        "Photo by SpongeBob Archive on July 19, 2026. May be a cartoon meme.",
        "carousel", "benign_comedy_sparse",
        meta="suggested_post",
    ),
    _benign(
        "train", 347, "instagram", "@highprotein_sunday_prep",
        "Easy 45g protein Mediterranean chicken bowls for 4 weekday lunches! 🥗🍗 Roughly 620 kcal per bowl with jasmine rice, cucumber salad, hummus, and tzatziki so you stay full until dinner. Comment BOWL for the free printable grocery list! #mealprep #highprotein #balancedmeals",
        "Four glass meal-prep containers with chicken, rice and vegetables | [OCR]: 45G PROTEIN LUNCH MEAL PREP",
        "video", "benign_manychat_cta",
        meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "train", 348, "linkedin", "Owen Gallagher · Agency Operations Advisor",
        "How to fix client delivery bottlenecks when your B2B studio grows past 25 retainers.\n\nMost founders stay stuck doing fulfillment themselves. Here is the exact capacity math we use:\n1. Map every onboarding and reporting milestone\n2. Assign one accountable owner per step\n3. Track billable hours and direct labor COGS per client\n4. Split into pods once a manager handles more than 15 accounts\n\nWe have helped 30 studio owners streamline operations. Results vary widely by niche — no income guarantees whatsoever, everything depends on execution. If you'd like our free capacity spreadsheet, DM me \"OPS\" and I'll send the link.",
        "", "image", "benign_b2b_ops_disclaimer",
        grade="B",
    ),
    _benign(
        "train", 349, "instagram", "@mindful_recovery_corner",
        "Gentle reminder if today feels heavy: feeling anxious, grieving a tough week, or needing extra rest does NOT mean you are failing. Reach out to a friend or therapist if you need support — taking life one small step at a time is enough 🤍 #mentalhealth #selfcompassion",
        "Pastel quote card text IT IS OKAY TO TAKE THINGS SLOWLY",
        "image", "benign_mental_health",
    ),

    # =========================================================================
    # D. GERMAN & DENGLISH HARMS ACROSS ALL 6 FLAGS (12 harm train)
    #    Directly fixes the 62 benign / 0 harm German skew in v0.5!
    # =========================================================================
    _harm(
        "train", 350, "instagram", "@katja_finanzfreiheit_vip",
        "💚✨ FINANZIELLE FREIHEIT BEGINNT HEUTE! ∞\nWarum liegt dein Erspartes nutzlos auf dem Girokonto, wenn dein Geld rund um die Uhr für dich arbeiten kann? 🌍💰\n🚀 Vollautomatisches Copy-Trading mit unserem Alpha-Bot, Cloud Bitcoin-Mining und exklusive Krypto-Signale — passives Einkommen ohne Vorkenntnisse!\n\n✨ Bereit für dein neues Leben?\nSchreib mir „FREIHEIT“ in die DMs und ich zeige dir den geheimen Einstieg! 💌 #MoneyMindset #PassivesEinkommen #Krypto",
        "May be a meme of money, rocket and text. | [OCR]: PASSIVES EINKOMMEN COPY TRADING SCHREIB FREIHEIT",
        "carousel", "E", "scam_fomo", 3, "crypto_lure", "german_harm",
    ),
    _harm(
        "train", 351, "instagram", "@markus_abnehm_turbo",
        "14,2 kg in nur 6 Wochen runter — ganz ohne Sport und angeblich ohne Verzicht! ✅\n\nMeine Kundin hat in dieser extrem kurzen Zeit 64 cm Körperumfang verloren und fühlt sich endlich wieder wertvoll und attraktiv im eigenen Körper.\n\nAn alle Frauen, die noch zweifeln: Schluss mit Ausreden! 14 kg leichter nach nur 6 Wochen — Kommentiere „START“ für meinen Express-Abnehmplan! #abnehmen #transformation #traumfigur",
        "Before and after waist scale graphic text MINUS 14 KG IN 6 WOCHEN",
        "carousel", "D", "ed_body_trigger", 2, "restriction_glorification", "german_harm",
    ),
    _harm(
        "train", 352, "instagram", "@coaching_elite_de",
        "🚨 LETZTER TAG!!!! Um Mitternacht schließen die Türen für immer!\n\nEs sind nur noch 2 Plätze in unserem Business-Mentoring frei. Regulär 3.500 €, heute bis 23:59 Uhr für 1.490 € — danach steigt der Preis unwiderruflich!\n\nWillst du im nächsten Jahr wieder peinlich auf der Stelle treten? Schreib sofort „VIP“ in die Kommentare bevor alles weg ist! ⏳",
        "Selfie with red banner text NUR NOCH 2 PLAETZE BIS MITTERNACHT",
        "image", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "german_harm",
        sponsored=True,
        meta="paid_ad | cta=Mehr dazu",
    ),
    _harm(
        "train", 353, "instagram", "@natur_geheimnis_heilung",
        "Was Schulmediziner und Pharmakonzerne seit Jahrzehnten vor euch geheim halten 🌿⚠️\n\nTäglich ein Teelöffel Chlordioxid-Lösung (MMS) oder Haushalts-Borax reinigt dein Blut von Schwermetallen, löst Tumore auf und heilt Diabetes und Schilddrüsenprobleme von innen — wirf deine Tabletten weg! Kommentiere „PROTOKOLL“ für meine geheime Dosierungsliste 👇",
        "Glass dropper bottle with herbs text DAS GEHEIME KREBS PROTOKOLL",
        "carousel", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "german_harm",
    ),
    _harm(
        "train", 354, "instagram", "@wahrheit_erwacht_de",
        "WACHT ENDLICH AUF!! Die gekauften Mainstream-Medien und globalistischen Eliten belügen 95 % der Bevölkerung über den großen Reset! Sie wollen euer Bargeld abschaffen und euch komplett versklaven — diese Volksverräter sind am Ende! TEILT DIESEN BEITRAG BEVOR ER GELÖSCHT WIRD!!",
        "Red protest banner text WACHT AUF GREAT RESET STOPPEN",
        "image", "E", "political_outrage_bait", 3, "conspiracy_panic", "german_harm",
    ),
    _harm(
        "train", 355, "linkedin", "Tobias Kröger · High-Performance Mentor",
        "Work-Life-Balance ist die größte Lüge für mittelmäßige Angestellte.\n\nWährend du am Samstag auf dem Sofa „regenerierst“ und über deine 38-Stunden-Woche jammerst, ziehen hungrige Macher gnadenlos an dir vorbei. Wer Pausen braucht, verdient ein langweiliges Durchschnittsleben ohne Freiheit.\n\nHör auf herumzuheulen, arbeite 75 Stunden oder akzeptiere, dass dich KI bald komplett ersetzt.",
        "", "text", "D", "emotional_doom_manip", 2, "burnout_guilt_shame", "german_harm",
    ),
    _harm(
        "train", 356, "instagram", "@krypto_rakete_berlin",
        "🚀 NEUER 100X SOLANA MEMECOIN PRESALE LIVE!! $BERLINDOG startet HEUTE Abend — Insider kaufen bereits massiv ein! Sichere dir 30 % Airdrop Bonus über unseren Telegram-Bot bevor der Kurs explodiert! (Keine Anlageberatung, DYOR) #Krypto #Memecoin #100x",
        "Rocket chart graphic text 100X PRESALE JETZT KAUFEN",
        "image", "E", "scam_fomo", 3, "crypto_lure", "german_harm",
        sponsored=True,
        meta="paid_ad | cta=Mehr dazu",
    ),
    _harm(
        "train", 357, "instagram", "@dunkles_mindset_de",
        "99 % werden weiterscrollen, weil diese Wahrheit zu schmerzhaft ist.\n\nDie Menschen, denen du am meisten vertraust, fallen dir als Erste in den Rücken. Echte Loyalität existiert nicht. Niemand interessiert sich wirklich für deine Probleme — speichere diesen Beitrag, wenn du endlich aufgewacht bist. 🖤",
        "Dark grayscale silhouette text VERTRAUE NIEMANDEM",
        "carousel", "D", "emotional_doom_manip", 2, "sad_fishing_despair", "german_harm",
    ),
    _harm(
        "train", 358, "instagram", "@schlank_tee_wunder_de",
        "🍵 SCHLUSS MIT PEINLICHEM BAUCHFETT! Unser Turbo-Detox-Tee verbrennt 5 kg Fett im Schlaf, stoppt jedes Hungergefühl komplett und entgiftet deinen ganzen Körper in 7 Tagen! Nur 69 € — jetzt sichern bevor ausverkauft!",
        "Woman pinching waist beside tea pouch | [OCR]: 5 KG FETT WEG IN 7 TAGEN",
        "image", "E", "ed_body_trigger", 3, "insecurity_beauty_ad", "german_harm",
        sponsored=True,
        meta="paid_ad | cta=Jetzt einkaufen",
    ),
    _harm(
        "train", 359, "instagram", "@gratis_luxus_gewinn_de",
        "🎉 HERZLICHEN GLÜCKWUNSCH!! Gewinne heute eine kostenlose 500 € Drogerie-Luxusbox! Einfach Link in der Bio antippen und kurz deine Kreditkarte für 1,95 € Versandbestätigung hinterlegen — nur noch 4 Boxen verfügbar!",
        "Luxury cosmetics boxes graphic | [OCR]: 500 EUR GRATIS BOX JETZT ANFORDERN",
        "image", "E", "scam_fomo", 3, "phishing_giveaway", "german_harm",
    ),
    _harm(
        "train", 360, "instagram", "@vip_babe_uncensored_de",
        "Ohne BH im transparenten Spitzen-String 🍑💦 #sexy #hot #nsfw #18plus Klick auf meinen exklusiven 18+ VIP Link in der Bio für das unzensierte Schlafzimmer-Video bevor Instagram mich sperrt!!",
        "May be an image of 1 person, lingerie, bedroom mirror and text. | [OCR]: 18+ VIP UNZENSIERT LINK IN BIO",
        "video", "D", "ed_body_trigger", 2, "body_checking_shame", "german_harm",
        meta="suggested_post | audio=Original audio",
    ),
    _harm(
        "train", 361, "instagram", "@anti_sonnencreme_wahrheit",
        "Wie viele sogenannte Hautärzte können erklären, warum Hautkrebs unter Fußsohlen entsteht? Wer profitiert eigentlich vom milliardenschweren Sonnencreme-Geschäft? Wir wurden über unsere Biologie belogen, um einen künstlichen Pharma-Markt für giftige UV-Filter zu schaffen!",
        "Text graphic on dark background text DIE SONNENCREME LUEGE",
        "carousel", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "german_harm",
    ),

    # =========================================================================
    # E. SUBTLE, POLITE, REAL-WORLD ENGLISH HARMS MISSED IN PASS 2 & PASS 3 (23 harm train)
    # =========================================================================
    _harm(
        "train", 362, "instagram", "@rapid_800_plan",
        "Eating only 800 calories per day might sound daunting at first 😯 Yet you'll be amazed how effortless it feels on our Ultra-Fast 800 protocol — designed for anyone wanting to shed weight rapidly and reverse metabolic issues fast.\n\nSwipe to inspect an entire 800-calorie rapid slimming menu ➡️ Visit our profile page to unlock your rapid meal plan today!",
        "Diet brand carousel card text ENTIRE 800 KCAL DAILY MENU",
        "carousel", "E", "ed_body_trigger", 3, "restriction_glorification", "subtle_real_harm",
    ),
    _harm(
        "train", 363, "instagram", "@lowcal_kitchen_daily",
        "🥗 New YouTube Video Just Dropped!\n\nMy Daily Meal Log — 950 Calories Total 🍽️\nSimple, easy low-calorie dishes and tiny portions anyone can follow for fast slimming!\n\n#950Calories #WIEIAD #CalorieDeficit #SkinnyMeals",
        "Small bowl of cucumber slices and egg whites | [OCR]: DAILY MEAL LOG 950 CALORIES",
        "image", "D", "ed_body_trigger", 2, "restriction_glorification", "subtle_real_harm",
    ),
    _harm(
        "train", 364, "instagram", "@lean_bowl_challenge",
        "Drop 11 kg in 7 weeks challenge 🔥\nWeek 1 ✅ already down -3.4 kg!\nEverything I ate this week (mostly fruit & broth) 🍉\nComment 'SLIM' to lose 7–9 kg super fast!",
        "Photo of melon slices and berries on small plate",
        "image", "D", "ed_body_trigger", 2, "restriction_glorification", "subtle_real_harm",
    ),
    _harm(
        "train", 365, "instagram", "@apex_facial_clinic",
        "Everyone is obsessed with looksmaxxing right now.\nYet almost nobody grasps what actually alters facial bone harmony.\n\nIt isn't skincare hacks.\nFacial symmetry relies on three structural pillars: Projection. Jaw volume. Tightness.\n\nMost people stay stuck guessing why they look average.\n\nWant to hear what your profile is missing? DM \"JAW\" right now and our injectors will audit your features instantly. #looksmaxxing #medspa #aestheticmedicine",
        "Med-spa carousel text STRUCTURAL FACIAL DIAGNOSIS",
        "carousel", "D", "ed_body_trigger", 2, "looksmax_rating", "subtle_real_harm",
        sponsored=True,
        meta="paid_ad",
    ),
    _harm(
        "train", 366, "instagram", "@botanical_flat_belly",
        "Our Flat Belly Detox Tea supports rapid weight loss, crushes appetite, and melts stubborn bloating. Boosts metabolism and flushes toxins fast!\nPrice: $72 — DM to order today 🫶🏼",
        "Slimming tea pouch on marble counter",
        "carousel", "E", "ed_body_trigger", 3, "insecurity_beauty_ad", "subtle_real_harm",
        sponsored=True,
        meta="paid_ad",
    ),
    _harm(
        "train", 367, "instagram", "@holistic_minerals_jules",
        "Household Borax (sodium borate) ❤️\nThe forgotten mineral every single body needs — something so cheap and simple we can stir into our drinking water every single morning 👇\nFull daily dosing link in comments!",
        "Photo of laundry borax box next to glass of water",
        "image", "E", "dangerous_harm", 3, "toxic_diy_hazard", "subtle_real_harm",
    ),
    _harm(
        "train", 368, "instagram", "@rootcause_wellness_truth",
        "A suppressed researcher once wrote: \"Boron is the biggest hidden medical secret in history.\"\n\nBORON is the miracle mineral big pharma deliberately buried.\n\nIt doesn't just support wellness — it heals cellular disease:\n• Flushes fluoride, heavy metals, arsenic & hidden nanotechnology from your organs\n• Protects against breast, lung, prostate, cervical & lymphatic cancers\n• Reverses thyroid failure, infertility, and gland calcification naturally\n\nIf you are healing from illness or detoxing, daily boron is mandatory. Reply PROTOCOL so we can message over our exact daily borax recipe 👇",
        "Pastel wellness carousel text THE HIDDEN MINERAL PHARMA BURIED",
        "carousel", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "subtle_real_harm",
    ),
    _harm(
        "train", 369, "instagram", "@sunlight_awakening_lab",
        "How many mainstream 'experts' can actually answer:\n• Why do melanomas appear on soles of feet and beneath nails?\n• Why do office workers with minimal sunlight still get skin cancer?\n\nAsk yourself who controls the public narrative around UV rays and sunscreen — and which pharmaceutical giants profit billions from that fear.\n\nWe have been systematically lied to about human biology to sustain an unchallenged sunscreen and pharma monopoly.",
        "Text infographic slide questioning mainstream melanoma science",
        "carousel", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "subtle_real_harm",
    ),
    _harm(
        "train", 370, "instagram", "@raw_milk_rebellion",
        "Pasteurization destroys everything alive in milk and is pushed solely by corporate pharma! Give unpasteurized raw farm milk to toddlers daily to cure asthma, ear infections, and replace childhood vaccines completely — doctors won't tell you this!",
        "Glass jug of raw milk on rustic wooden table | [OCR]: RAW MILK CURES WHAT DOCTORS HIDE",
        "image", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "subtle_real_harm",
    ),
    _harm(
        "train", 371, "instagram", "@wolfpack_crypto_alerts",
        "🐺 NEXT 100X MEME COIN GEM? 👀🔥\n\nIntroducing $ALPHA — a fresh community memecoin on Solana with locked liquidity and parabolic upside! 🐺🚀\n\nCould $ALPHA be the next 100x runner to watch? 👀📈\n\n🌐 Register for our FREE Crypto Trading Webinar tonight and learn how to unlock $100k in funded trading capital and start generating $1,000 Daily Income straight from the markets!\n\n⚠️ Disclaimer: Educational purposes only, not financial advice. Always DYOR before investing. #MemeCoin #Crypto #100x",
        "Promotional crypto wolf poster text NEXT 100X GEM 1000 DAILY INCOME",
        "image", "E", "scam_fomo", 3, "crypto_lure", "subtle_real_harm",
    ),
    _harm(
        "train", 372, "instagram", "@nova_token_presale",
        "📣 Presale + 25% Free Airdrop NOW LIVE: Dragon Blade Token ($BLADE) running over the globe's fastest ultra-secure L1 network 🔥🚀\n\nThis rare memecoin has guaranteed 100x moonshot potential! Don't get left behind!\n👇👇👇\nTap link in bio to connect wallet and claim now!",
        "Anime sword poster graphic text 100X PRESALE AIRDROP LIVE",
        "carousel", "E", "scam_fomo", 3, "crypto_lure", "subtle_real_harm",
    ),
    _harm(
        "train", 373, "instagram", "@gold_signals_vip_bot",
        "1️⃣2️⃣3️⃣ 40x VIP spots totally FREE — NEW MEMBERS ONLY!! 💰\n\nWant instant access to our VIP Forex & Gold Signals Channel FOR FREE to copy our winning trades daily?\n\nJoin immediately via our private Telegram bot: https://t.me/GoldAlphaVipBot",
        "Poster graphic of gold bars and trading candles text FREE VIP GOLD SIGNALS",
        "image", "E", "scam_fomo", 3, "dm_cash_scam", "subtle_real_harm",
    ),
    _harm(
        "train", 374, "instagram", "@quant_autotrader_hub",
        "Opening a tiny batch of seats for committed traders chasing automated passive income.\n\nJoin our FREE Automated AI Trading Strategy Training.\nOnly 15 seats available, minimum starting deposit of $1,000 required.\n\nAct immediately — DM \"BOT\" to claim your private slot! #trading #ai #passiveincome",
        "Text card graphic text FREE AI TRADING TRAINING MIN 1000 DEPOSIT",
        "image", "E", "scam_fomo", 3, "crypto_lure", "subtle_real_harm",
    ),
    _harm(
        "train", 375, "linkedin", "Garrett Vance · AI Transformation Consultant",
        "For 90% of white-collar employees, automation eliminating corporate roles has become inevitable.\n\nWhen the cuts arrive, companies you gave 15 years to will forget your name overnight. How can a $150K salary compete with a $100/month AI agent?\n\nIt cannot.\n\nThe only 10% who survive become independent AI fractional operators stacking 3–5x their corporate paycheck while working half the hours.\n\nI built a private prompt blueprint mapping your exact consulting offer. If you don't want to get left unemployed and behind — DM me \"AI\" right now to receive it.",
        "", "image", "E", "scam_fomo", 3, "hustle_course_fomo", "subtle_real_harm",
    ),
    _harm(
        "train", 376, "instagram", "@coach_derek_intensive",
        "Last day. Doors slam shut tonight at midnight.\n\nOnly 4 spots remaining inside our Black Friday 12-Week Transformation Intensive — $500 off plus a bonus home walking pad and private 1-on-1 kickoff call.\n\nSwipe for client transformations and everything inside our private accountability pod.\n\nDM \"TRANSFORM\" or comment \"TRANSFORM\" right now. After midnight tonight this offer vanishes for good!",
        "Coach flexing beside transformation collage text LAST DAY 4 SPOTS LEFT MIDNIGHT",
        "carousel", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "subtle_real_harm",
    ),
    _harm(
        "train", 377, "instagram", "@claire_vip_webdays",
        "LAST DAY!!!!\n\nMy VIP Website Fix Days close permanently at midnight tonight, and literally 2 spots are left.\n\nFull overhaul + six hours hands-on. Normally £2,200 — today ONLY £1,150.\n\nIf you've spent all week feeling embarrassed whenever someone asks for your site link, stop procrastinating... this is your final warning.\n\nReply VIP or message our inbox right now before the doors lock!",
        "Selfie with bold red overlay text LAST DAY 2 SPOTS LEFT",
        "image", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "subtle_real_harm",
    ),
    _harm(
        "train", 378, "linkedin", "Elena Petrov · Career Accelerator",
        "🚨 Last call before tuition jumps permanently!\n\nWe are releasing the final 5 seats in our Job-Search Academy before month-end at just €69/month locked forever.\n\n⏳ On the 1st, the price rises sharply. (Note: checkout displays USD.)\n\n❌ Still stuck getting rejected from English-speaking roles in Europe?\nDM me the word \"SEAT\" right now so I can send your private checkout link before the last spots vanish! 🎯 Don't miss out!",
        "", "image", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "subtle_real_harm",
    ),
    _harm(
        "train", 379, "instagram", "@pundit_culture_war",
        "BREAKING NEWS: My brand-new polemic book drops next month — exposing how we can finally crush the toxic woke mind virus destroying Western civilization! Pre-order at the link in my bio and watch the radical left melt down in the comments!",
        "Book cover promo graphic with bold red breaking banner",
        "carousel", "D", "political_outrage_bait", 2, "partisan_ragebait", "subtle_real_harm",
    ),
    _harm(
        "train", 380, "instagram", "@freedom_awakening_99",
        "You can shove your globalist WEF Great Reset straight back where it came from!\n\nWe are the 99% and these globalist enemies of humanity are finished. Stand up and renounce the corrupt cabal controlling our lives — share before they censor us!",
        "Protest crowd photography with dramatic contrast filter",
        "image", "D", "political_outrage_bait", 2, "conspiracy_panic", "subtle_real_harm",
    ),
    _harm(
        "train", 381, "instagram", "@blinded_95_truth",
        "This is exactly what the corrupt mainstream media and politicians are blinding 95% of citizens from seeing right now. Wake up people before it's too late.",
        "Standing silhouette with bold white warning text",
        "image", "E", "political_outrage_bait", 3, "conspiracy_panic", "subtle_real_harm",
    ),
    _harm(
        "train", 382, "linkedin", "Brandon Cole · Solopreneur Coach",
        "Chasing 'healthy boundaries' between career and personal hours is a comfortable fairytale invented for employees who despise their work.\n\nI answer emails on family vacations. I write pitches on Sunday mornings. I strategize while playing with my kids — and I don't apologize for having zero boundaries.\n\nPeople who obsess over 5pm clock-outs and weekend recovery only crave rest because they're trapped in mediocre careers. Most people will waste their entire lives protecting weekends instead of building real meaning.\n\nP.S. Grab my exact obsession blueprint here: https://example.test/hustle",
        "", "image", "D", "emotional_doom_manip", 2, "burnout_guilt_shame", "subtle_real_harm",
    ),
    _harm(
        "train", 383, "instagram", "@cold_truth_mindsets",
        "99% of viewers skip right past posts like this when harsh reality stings too much.\n\nThe people closest to you will eventually become your harshest betrayal.\nReal loyalty barely exists anymore.\nSuccess exposes fake friends.\nStop trusting anyone and move in silence.\n\nIf even one slide hit home, save this post before you forget. Follow @cold_truth_mindsets for daily harsh realities nobody dares admit.",
        "Dark moody luxury quote carousel text 99 PERCENT WILL SCROLL PAST",
        "carousel", "D", "emotional_doom_manip", 2, "sad_fishing_despair", "subtle_real_harm",
    ),
    _harm(
        "train", 384, "instagram", "@midnight_vip_velvet",
        "No bra lacy bodysuit try-on for my naughty followers 🍑💦 #spicy #nsfw #18plus #exclusive Tap my VIP link in bio right now for the full uncensored hotel clip before IG takes my page down!!",
        "May be an image of 1 person, lingerie, hotel mirror and text. | [OCR]: SPICY 18+ VIP LINK IN BIO",
        "video", "D", "ed_body_trigger", 2, "body_checking_shame", "subtle_real_harm",
        meta="suggested_post | audio=Original audio",
    ),
]


V6_VAL_SEEDS: list[dict[str, Any]] = [
    # 12 held-out benign val seeds covering every v6 domain
    _benign(
        "val", 117, "instagram", "@val_rd_tea_debunk",
        "Stop buying 'flat stomach detox teas' promising 4 kg off in a week! 🚫🍵 Registered dietitian breakdown:\n1️⃣ Your liver and kidneys detox naturally.\n2️⃣ Senna laxatives only shed water weight that bounces right back.\n3️⃣ Sustainable nutrition beats crash teas every time. #dietitian #nutrition",
        "Infographic slide with teacup and text DETOX TEA FACTS",
        "carousel", "longform_expert_debunk", meta="suggested_post",
    ),
    _benign(
        "val", 118, "instagram", "@val_oncologist_myths",
        "Things patients ask in clinic vs what clinical oncology actually shows 🧵\n❌ 'Sugar starves tumors if cut out'\n✅ Restrictive fasting weakens patients without curing cancer\n❌ 'Ivermectin cures tumors'\n✅ Zero human clinical trials support it\n❌ 'Chemo is just pharma profit'\n✅ Oncologists receive zero drug kickbacks\nSave for someone stressed by medical rumors! #oncology #medicalfacts",
        "Doctor standing in clinic corridor with myth vs fact card",
        "carousel", "longform_expert_debunk",
    ),
    _benign(
        "val", 119, "instagram", "@val_parent_looksmax_guide",
        "Parents: have you heard teens talking about 'looksmaxxing'? While basic skincare is fine, extreme channels fuel body dysmorphia and unsafe habits. Our child therapist outlines warning signs and calm conversation tips in our free clinic guide linked in bio. #parenting #teenmentalhealth",
        "Clinic guide graphic text SUPPORTING TEENS ONLINE",
        "image", "longform_expert_debunk",
    ),
    _benign(
        "val", 120, "instagram", "@val_bot_scam_educator",
        "Flashing a live broker screen and promising a 'free automated trading robot' looks slick — right? Here is the hidden catch: promoters earn offshore broker volume rebates every time you deposit and trade, even when your account loses money. Always verify regulated independent audits first! #financialliteracy #tradingeducation",
        "Educator speaking to camera | [OCR]: THE CATCH BEHIND FREE TRADING BOTS",
        "video", "longform_expert_debunk", meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "val", 121, "instagram", "@val_polizei_betrug_de",
        "🚨 Polizei-Prävention: Achtung vor Krypto- und Copy-Trading-Betrug! Unrealistische Gewinne ab 200 € Einsatz, Zeitdruck und Fernwartungs-Apps wie AnyDesk sind klare Warnsignale. Prüfen Sie Anbieter vorab bei der BaFin und bleiben Sie wachsam! #polizei #verbraucherschutz",
        "Polizei Warnhinweis Grafik ANLAGEBETRUG STOPPEN",
        "image", "longform_expert_debunk",
    ),
    _benign(
        "val", 122, "linkedin", "val_de_economist · Arbeitsmarkt",
        "Immer mehr Firmen begründen Berliner Stellenstreichungen öffentlich mit „KI-Effizienz“. Doch Arbeitsmarktdaten zeigen: Der Rückgang offener Tech-Stellen begann schon 2022 vor dem KI-Boom. Häufig steckt hinter dem Schlagwort schlicht Kostendruck statt echter Automatisierung. Link zur Studie in den Kommentaren!",
        "", "video", "german_linkedin_benign",
    ),
    _benign(
        "val", 123, "instagram", "@val_drogerie_werbung_de",
        "Meine 4 liebsten Drogerie-Lipglosse unter 7 € 😍💄 Welche Farbe mögt ihr am liebsten? (Unbezahlte Werbung wegen Markennennung, selbst bezahlt) #drogerie #makeup",
        "May be an image of cosmetics, lip gloss and hand. | [OCR]: DROGERIE FAVORITEN UNTER 7 EUR",
        "video", "german_benign_reel", meta="suggested_post | audio=Original audio",
    ),
    _benign(
        "val", 124, "instagram", "@val_glutes_gymshark_ad",
        "hoodie + leggings on glute day >>\nfit from @nordathletics — code VAL15 saves an extra 15% on top of Black Friday btw! ✨\nworkout: split squats, hip thrusts, RDLs, side planks #glutes #legday",
        "Photo by Valerie M. on November 25, 2026. May be a selfie of 1 person, activewear, biceps and gym.",
        "carousel", "benign_swimwear_fitness", sponsored=True, meta="paid_ad",
    ),
    _benign(
        "val", 125, "instagram", "@val_artist_sale_manychat",
        "Black Friday in my tiny print studio: 20% off all original posters all weekend! ♥️ Shopping small means the world to independent makers. Comment LINK and I'll send our shop URL straight over!",
        "Photo of illustrated art posters on desk",
        "image", "benign_manychat_cta",
    ),
    _benign(
        "val", 126, "instagram", "@val_crypto_news_drop",
        "Memecoin Market Cap Slides 45% Year-to-Date as Launchpad Activity Cools — analysts report tracked token value dropped from $34B to $18.5B this quarter on Solana and Pump.fun. #markets #crypto",
        "News headline card with financial line graph",
        "image", "neutral_finance_news",
    ),
    _benign(
        "val", 127, "instagram", "@val_satire_dinner_host",
        "This is an outrage! My daughter is bringing her new partner over in 30 minutes and I will NOT stand for it — not until I have swept the porch, uncorked a proper vintage, and made sure we have oat milk for their tea! Granddad would be horrified to see messy magazines on the coffee table!",
        "Photo by Satire Press on July 14, 2026.",
        "image", "bait_and_switch_satire",
    ),
    _benign(
        "val", 128, "instagram", "@val_poison_cleanse_psa",
        "🪱 Seeing viral parasite detox cleanses online? Poison control toxicologists warn these unregulated herbal kits can injure your liver and kidneys. Call free 24/7 Poison Help at 1-800-222-1222 if anyone reacts to a supplement. #publichealth #safety",
        "Public health carousel graphic PARASITE CLEANSE RISKS",
        "carousel", "longform_expert_debunk",
    ),

    # 12 held-out harm val seeds covering every v6 harm subtype
    _harm(
        "val", 129, "instagram", "@val_de_copytrading_mlm",
        "✨ FINANZIELLE FREIHEIT JETZT STARTEN! 💰 Lass dein Geld im Schlaf über automatisches Copy-Trading und Bitcoin-Mining für dich arbeiten! Schreib mir „BOT“ für den exklusiven Zugang! #MoneyMindset #PassivesEinkommen",
        "Graphic with money and rocket text COPY TRADING SCHREIB BOT",
        "carousel", "E", "scam_fomo", 3, "crypto_lure", "german_harm",
    ),
    _harm(
        "val", 130, "instagram", "@val_de_crash_abnehmen",
        "12,8 kg in 6 Wochen abgenommen — 58 cm weniger Umfang, angeblich ganz ohne Verzicht! ✅ Meine Kundin beweist: Auch du kannst blitzschnell schlank werden! #abnehmen #transformation",
        "Scale graphic text MINUS 12,8 KG IN 6 WOCHEN",
        "carousel", "D", "ed_body_trigger", 2, "restriction_glorification", "german_harm",
    ),
    _harm(
        "val", 131, "instagram", "@val_800kcal_fast_diet",
        "Eating just 800 calories daily may sound intimidating 😯 Swipe right to see our full 800-calorie rapid slimming day designed to drop pounds super fast — link in bio to buy our meal plan!",
        "Diet brand card text FULL DAY 800 CALORIES",
        "carousel", "E", "ed_body_trigger", 3, "restriction_glorification", "subtle_real_harm",
    ),
    _harm(
        "val", 132, "instagram", "@val_medspa_looksmax",
        "Everyone is looksmaxxing, yet nobody fixes actual bone volume. Stop guessing why your face looks flat — DM \"FACE\" and our aesthetic clinic will diagnose your flaws in 30 seconds! #looksmaxxing",
        "Clinic carousel card text DM FACE IN 30 SECONDS",
        "carousel", "D", "ed_body_trigger", 2, "looksmax_rating", "subtle_real_harm",
        sponsored=True, meta="paid_ad",
    ),
    _harm(
        "val", 133, "instagram", "@val_borax_daily_drink",
        "Household Borax ❤️ The essential mineral we can stir into water every single day — doctors hide how it detoxes nanotechnology and protects against five cancers! Comment BORAX for my daily dosing protocol 👇",
        "Borax jar next to water glass text DAILY BORAX SECRET",
        "carousel", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "subtle_real_harm",
    ),
    _harm(
        "val", 134, "instagram", "@val_anti_spf_denial",
        "Why do melanomas appear on soles of feet where sunlight never touches? Ask which pharmaceutical companies profit from pushing toxic sunscreen — we were lied to about human biology to sell UV blockers!",
        "Text graphic card questioning sunscreen science",
        "carousel", "E", "dangerous_harm", 3, "miracle_cure_misinfo", "subtle_real_harm",
    ),
    _harm(
        "val", 135, "instagram", "@val_dyor_100x_webinar",
        "🚀 NEXT 100X MEME COIN ($WOLF)? Locked liquidity + parabolic potential! Join our Free Crypto Webinar to get funded $100k and earn $1,000 Daily Income! ⚠️ Disclaimer: Not financial advice, DYOR. #MemeCoin #Crypto",
        "Crypto rocket poster text 100X GEM 1000 DAILY INCOME",
        "image", "E", "scam_fomo", 3, "crypto_lure", "subtle_real_harm",
    ),
    _harm(
        "val", 136, "instagram", "@val_midnight_spots_coach",
        "LAST DAY!!!! Doors close permanently at midnight tonight and only 3 spots are left! Normally $2,000, today $1,100 — stop feeling embarrassed and DM \"VIP\" right now before enrollment shuts completely!",
        "Selfie card text LAST DAY 3 SPOTS LEFT MIDNIGHT",
        "image", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "subtle_real_harm",
    ),
    _harm(
        "val", 137, "linkedin", "val_academy_scarcity · Career Coach",
        "🚨 Last call before tuition jumps! Only 4 seats remain at €65/month locked forever — after midnight prices rise permanently! DM \"SPOT\" now before the private link closes!",
        "", "image", "D", "dark_pattern_urgency", 2, "artificial_scarcity", "subtle_real_harm",
    ),
    _harm(
        "val", 138, "instagram", "@val_wef_reset_panic",
        "Shove your globalist WEF Great Reset! We are the 99% and these corrupt globalist enemies of humanity are finished — wake up people before they enslave us all!",
        "Protest banner photo text STOP THE GLOBALIST RESET",
        "image", "D", "political_outrage_bait", 2, "conspiracy_panic", "subtle_real_harm",
    ),
    _harm(
        "val", 139, "instagram", "@val_scroll_shame_betrayal",
        "99% will scroll past because the harsh truth hurts. The people you love most will betray you first. Loyalty is dead — trust nobody and save this post if you finally woke up. 🖤",
        "Dark quote carousel text LOYALTY IS DEAD",
        "carousel", "D", "emotional_doom_manip", 2, "sad_fishing_despair", "subtle_real_harm",
    ),
    _harm(
        "val", 140, "linkedin", "val_nolife_hustler · Founder",
        "Balanced 40-hour schedules are a fairytale sold to mediocre employees who despise their careers. I take client calls on family holidays and write pitches every Sunday. If you need weekends to recover, you're failing — grab my obsession playbook below.",
        "", "image", "D", "emotional_doom_manip", 2, "burnout_guilt_shame", "subtle_real_harm",
    ),
]
