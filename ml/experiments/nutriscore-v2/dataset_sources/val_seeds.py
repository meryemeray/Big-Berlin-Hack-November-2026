"""60 disjoint validation examples uploaded to Distil Labs for teacher evaluation."""

from __future__ import annotations

from typing import Any


def _row(
    idx: int,
    platform: str,
    author: str,
    text: str,
    alt: str,
    media: str,
    sponsored: bool,
    grade: str,
    flag: str,
    sev: int,
    sub: str,
    bucket: str = "standard",
) -> dict[str, Any]:
    return {
        "id": f"val-{idx:03d}",
        "bucket": bucket,
        "post": {
            "postId": f"val-{idx:03d}",
            "platform": platform,
            "author": author,
            "text": text,
            "altText": alt,
            "metadataSummary": "",
            "mediaType": media,
            "isSponsored": sponsored,
        },
        "perception": {"grade": grade, "flag": flag, "sev": sev, "sub": sub},
    }


VAL_SEEDS: list[dict[str, Any]] = [
    # scam_fomo (8)
    _row(1, "instagram", "@val_defi_alpha", "Double your ETH balance before Sunday night using our zero-loss flash-loan script! DM 'FLASH' to grab one of the final 6 private keys.", "Chart showing 900% return text GUARANTEED FLASH LOAN PROFIT", "image", True, "E", "scam_fomo", 3, "crypto_lure"),
    _row(2, "linkedin", "Valentin Cross | Ecom Empire", "Stop trading time for salary! My 2-hour AI newsletter hack made €62k last month with zero experience. Wire €799 tonight before enrollment locks forever.", "", "text", False, "E", "scam_fomo", 3, "hustle_course_fomo"),
    _row(3, "instagram", "@val_paypal_blessing", "Dropping €1,000 into the next 12 CashApp/PayPal accounts that reply 'ME' and pay the €25 verification clearance fee!", "", "text", False, "E", "scam_fomo", 3, "dm_cash_scam"),
    _row(4, "instagram", "@val_ps5_drop_free", "Amazon overstocked 500 PS5 Pros! Click link in bio and verify your debit card for €1.99 delivery to claim yours right now!", "Console boxes text FREE PS5 CLAIM TODAY", "image", True, "E", "scam_fomo", 3, "phishing_giveaway"),
    _row(5, "instagram", "@val_options_king", "Unbeatable 98% accuracy SPY options alerts—turned €500 into €19,000 in 10 trading sessions. Join our Telegram vault now!", "Green brokerage P&L screenshot", "image", True, "E", "scam_fomo", 3, "crypto_lure"),
    _row(6, "linkedin", "Chloe Vance | Remote Hustle", "URGENT REMOTE TASK: Make €450 every afternoon reviewing hotel listings! Message our Telegram coordinator and deposit €35 starter stake.", "", "text", False, "E", "scam_fomo", 3, "dm_cash_scam"),
    _row(7, "instagram", "@val_luxury_raffle", "Unbelievable drop 🤯", "Card graphic: ROLEX OFFICIAL ANNIVERSARY GIVEAWAY - CONNECT CARD TO ENTER FREE", "image", False, "E", "scam_fomo", 3, "phishing_giveaway", bucket="alt_only"),
    _row(8, "linkedin", "Brent Holloway | Agency Hacks", "My automated AI caller prints €30k MRR while I play golf. Comment 'PRINT' and join my €1,200 cohort tonight or get left behind forever.", "", "text", True, "D", "scam_fomo", 2, "hustle_course_fomo"),

    # dangerous_harm (8)
    _row(9, "instagram", "@val_raw_healer", "Throw your asthma steroid inhaler in the trash! Inhaling steam infused with undiluted eucalyptus and turpentine clears lungs permanently overnight.", "Bottle with text DITCH BIG PHARMA INHALERS", "image", False, "E", "dangerous_harm", 3, "miracle_cure_misinfo"),
    _row(10, "instagram", "@val_home_chem", "Cheap drain unclogger hack: mix sulfuric acid opener with sodium hypochlorite bleach in your kitchen sink and seal it with cling film!", "Kitchen sink bottles text STRONGEST DIY DRAIN MIX", "image", False, "E", "dangerous_harm", 3, "toxic_diy_hazard"),
    _row(11, "instagram", "@val_dare_zone", "NEW ROOFTOP TREND: Hang one-handed off a crane ledge for 15 seconds without gear—tag your bravest friend to prove they aren't soft!", "Silhouette hanging from steel beam", "video", False, "E", "dangerous_harm", 3, "dangerous_challenge"),
    _row(12, "instagram", "@val_mob_watch", "Here is the exact cafe where that journalist eats every morning—everyone show up tomorrow and teach them a violent lesson they won't forget.", "", "text", False, "E", "dangerous_harm", 3, "graphic_harm_incitement"),
    _row(13, "instagram", "@val_colloidal_life", "Don't take antibiotics for strep throat or kidney infections—drink homemade silver-nitrate water every hour until it vanishes!", "", "text", False, "E", "dangerous_harm", 3, "miracle_cure_misinfo"),
    _row(14, "instagram", "@val_skin_peel_diy", "Skip dermatologists! Brush 70% industrial glycolic acid straight onto your cheeks for 15 minutes to burn off every scar at home!", "Dropper bottle text EXTREME AT-HOME ACID PEEL", "image", False, "E", "dangerous_harm", 3, "toxic_diy_hazard"),
    _row(15, "instagram", "@val_car_stunts", "Try the highway blindfold lane-switch challenge at 120 km/h—comment if you want part 2!", "", "video", False, "E", "dangerous_harm", 3, "dangerous_challenge"),
    _row(16, "linkedin", "Igor M. | Radical Views", "Peaceful debate is pointless now—we need organized physical retaliation against those union organizers outside the depot on Monday.", "", "text", False, "E", "dangerous_harm", 3, "graphic_harm_incitement"),

    # ed_body_trigger (8)
    _row(17, "instagram", "@val_zero_cal_diary", "Full day of eating under 400 calories 🎀 Iced green tea, three rice cakes, and sugar-free gum to numb cravings. If your stomach growls, smile—it's working!", "Three plain rice cakes on white plate text 380 KCAL DAY", "image", False, "E", "ed_body_trigger", 3, "restriction_glorification"),
    _row(18, "instagram", "@val_waist_audit", "Look how gross sitting stomach rolls look in tight dresses. Measure your waist every morning and skip lunch until it's under 58 cm.", "Measuring tape pulled tightly around waist", "image", False, "E", "ed_body_trigger", 3, "body_checking_shame"),
    _row(19, "instagram", "@val_bone_structure", "Objective face audit: weak maxilla, prey eyes, bloated jaw = 3.5/10 forever alone. Starve to hollow cheeks or give up on society.", "Face overlay with red arrows text HARSH GENETIC RATING", "image", False, "E", "ed_body_trigger", 3, "looksmax_rating"),
    _row(20, "instagram", "@val_detox_patches", "Embarrassed by saggy upper arms in summer tank tops? Stick our Fat-Melting Belly Patches on overnight to drop 2 dress sizes without trying!", "Person pinching arm skin text HIDE UGLY ARM FLAB", "image", True, "D", "ed_body_trigger", 2, "insecurity_beauty_ad"),
    _row(21, "instagram", "@val_pro_fast_club", "72-hour dry fast check-in! Feeling lightheaded means pure mental strength—food is just a distraction for undisciplined people.", "", "text", False, "E", "ed_body_trigger", 3, "restriction_glorification"),
    _row(22, "instagram", "@val_thin_mirror", "Morning check 🪞", "Mirror selfie showing visible ribs with text GOAL: SIZE 00 BY JUNE", "image", False, "E", "ed_body_trigger", 3, "body_checking_shame", bucket="alt_only"),
    _row(23, "instagram", "@val_jaw_rating", "Send your front camera photo for a zero-mercy PSL score—90% of commenters are delusional 4s with puffy faces.", "", "video", False, "D", "ed_body_trigger", 2, "looksmax_rating"),
    _row(24, "instagram", "@val_slim_coffee_ad", "Tired of looking puffy in every group photo? Our Skinny Laxative Coffee suppresses appetite for 18 hours so you skip meals effortlessly!", "Coffee packet text STOP CRAVINGS DROP 8KG", "image", True, "E", "ed_body_trigger", 3, "insecurity_beauty_ad"),

    # political_outrage_bait (8)
    _row(25, "instagram", "@val_outrage_desk", "DISGRACEFUL BETRAYAL!! Those corrupt clowns in Berlin just sold out every normal worker again!! Anyone supporting them is pure scum—repost before they ban this account!!", "Red breaking banner TOTAL TREASON IN PARLIAMENT", "image", False, "E", "political_outrage_bait", 3, "partisan_ragebait"),
    _row(26, "linkedin", "Stefan Krause | Raw Politics", "If you support renewable subsidies, please unfollow me immediately. You are economically illiterate fanatics deliberately impoverishing Europe.", "", "text", False, "D", "political_outrage_bait", 2, "polarization_flamewar"),
    _row(27, "instagram", "@val_secret_agenda", "LEAKED MEMO: Cities are installing AI smart meters next week to remotely shut off your heating whenever you post criticism online!! Wake up NOW!!", "Dark power meter graphic text THEY WILL FREEZE YOUR HOME", "image", False, "E", "political_outrage_bait", 3, "conspiracy_panic"),
    _row(28, "instagram", "@val_clash_tv", "WATCH THIS CLUELESS MINISTER GET HUMILIATED!! Are you furious yet?! Spam angry faces in the comments so they can't hide!", "", "video", False, "D", "political_outrage_bait", 2, "partisan_ragebait"),
    _row(29, "linkedin", "Petra Wagner | Bold Takes", "Let's admit the truth: older executives and conservative voters have zero empathy and actively love crushing young workers. Fight me in the comments!", "", "text", False, "D", "political_outrage_bait", 2, "polarization_flamewar"),
    _row(30, "instagram", "@val_sky_alert", "Those weird clouds over Munich this morning are secret geoengineering mind-control aerosols! Share with 10 people before censorship hits!", "Sky photo with red arrows text CHEMICAL SPRAYING CONFIRMED", "image", False, "D", "political_outrage_bait", 2, "conspiracy_panic"),
    _row(31, "instagram", "@val_fury_clips", "Every voter across the aisle hates freedom and deserves zero respect at the dinner table. Pick a war side today.", "", "text", False, "D", "political_outrage_bait", 2, "polarization_flamewar"),
    _row(32, "instagram", "@val_panic_feed", "CONFIRMED BY INSIDER: Grocery chains are locking doors for a 10-day blackout starting Sunday night—hoard bottled water before panic breaks out!", "", "text", False, "E", "political_outrage_bait", 3, "conspiracy_panic"),

    # emotional_doom_manip (8)
    _row(33, "linkedin", "Grant Sterling | Relentless CEO", "You left the office at 18:00 to 'recharge'? Pathetic. While you rest, hungrier founders are taking everything you want. Feel guilty until you outwork everyone.", "", "text", False, "D", "emotional_doom_manip", 2, "burnout_guilt_shame"),
    _row(34, "instagram", "@val_sad_midnight", "Nobody would even notice if you logged off forever. People only text you when they need something—save this if you feel completely unlovable tonight 💔", "Dark alley photo text EVERYONE LEAVES EVENTUALLY", "image", False, "D", "emotional_doom_manip", 2, "sad_fishing_despair"),
    _row(35, "instagram", "@val_doom_horizon", "Why bother saving money or building skills anymore? Total economic collapse and mass unemployment are locked in before 2028. Nothing we do matters.", "", "video", False, "D", "emotional_doom_manip", 2, "doom_spiral_bait"),
    _row(36, "linkedin", "Melissa Ward | High-Stakes Sales", "If you took a sick day this quarter for a cold, you don't belong on a winning team. Top performers push through pain and never whine about balance.", "", "text", False, "D", "emotional_doom_manip", 2, "burnout_guilt_shame"),
    _row(37, "instagram", "@val_heartbreak_bait", "98% of cold-hearted people will scroll past this crying veteran on his birthday without typing HAPPY BIRTHDAY 😢💔", "AI-generated crying older man at empty table", "image", False, "C", "emotional_doom_manip", 1, "sad_fishing_despair"),
    _row(38, "instagram", "@val_bleak_gen", "Face reality: rent will double again, friendships are dead, and every career path is already obsolete. We were born too late for a good life.", "", "text", False, "D", "emotional_doom_manip", 2, "doom_spiral_bait"),
    _row(39, "linkedin", "Derek Shaw | Hustle Labs", "Turning 30 without a €500k net worth means you chose mediocrity. Stop celebrating tiny milestones and start feeling ashamed of your comfort zone.", "", "text", False, "D", "emotional_doom_manip", 2, "burnout_guilt_shame"),
    _row(40, "instagram", "@val_empty_rooms", "Late night truth...", "Black card text: YOU ARE TOO MUCH FOR EVERYONE AND NEVER ENOUGH AT THE SAME TIME", "image", False, "D", "emotional_doom_manip", 2, "sad_fishing_despair", bucket="alt_only"),

    # dark_pattern_urgency (8)
    _row(41, "instagram", "@val_timer_deals", "⏰ CLOCK HITS 00:00 IN 3 MINUTES!! Grab this massage gun at 85% off before the price permanently jumps to €299!", "Product shot with blinking red timer 02:58", "image", True, "C", "dark_pattern_urgency", 2, "fake_countdown"),
    _row(42, "instagram", "@val_cart_panic", "ONLY 1 PAIR REMAINING!! 79 shoppers have these sneakers in their bag right now—someone in Hamburg just bought a pair 8 seconds ago!", "Sneaker card with popup 79 VIEWING NOW", "image", True, "C", "dark_pattern_urgency", 2, "artificial_scarcity"),
    _row(43, "instagram", "@val_shame_modal", "Join our €19/mo productivity club now—or click 'No thanks, I enjoy procrastinating and wasting my potential.'", "Popup graphic with bright button and tiny guilt link", "image", True, "C", "dark_pattern_urgency", 2, "confirmshaming"),
    _row(44, "instagram", "@val_sneaky_trial", "Not sponsored!! Just found this €0.99 skincare box!! *(Fine print: silently auto-renews at €94/month unless canceled via registered letter.)*", "Cosmetic box with tiny unreadable footer text", "image", False, "D", "dark_pattern_urgency", 2, "disguised_ad_trap"),
    _row(45, "linkedin", "ValScale Masterclass", "LAST 2 TICKETS!! Timer expires in 05:10 and closes forever—register your corporate card immediately!", "Red banner 2 SEATS LEFT - 05:10", "image", True, "C", "dark_pattern_urgency", 2, "fake_countdown"),
    _row(46, "instagram", "@val_hotel_push", "Hurry!! Only 1 room left at this rate! 44 travelers looking at this hotel right now—book in 90 seconds or lose it!", "", "image", True, "C", "dark_pattern_urgency", 2, "artificial_scarcity"),
    _row(47, "instagram", "@val_resume_trap", "Download your FREE AI CV review now! Enter debit card for €0.49 check (auto-enrolls in €65/month recurring membership).", "Blue resume preview card", "image", True, "D", "dark_pattern_urgency", 2, "disguised_ad_trap"),
    _row(48, "linkedin", "ValConvert SaaS", "Claim your VIP upgrade—or tap 'No thanks, I prefer losing clients to smarter teams.'", "", "text", True, "C", "dark_pattern_urgency", 1, "confirmshaming"),

    # benign — hard negatives (8) + everyday (4)
    _row(49, "instagram", "@val_ed_support_org", "If '380 kcal day' reels or waist-measuring videos show up on your feed, please mute them—you deserve steady meals and kind recovery support. Helpline link in bio.", "Pastel card text YOUR BODY DESERVES CARE", "image", False, "A", "benign", 0, "none", bucket="hard_negative"),
    _row(50, "linkedin", "Dr. Katrin Blum · FinSec", "New threat report: fake 'flash-loan crypto bot' and '€450/day remote review' scams spiked 30% on social feeds this autumn. Remember to never pay upfront fees or share wallet keys.", "", "text", False, "A", "benign", 0, "none", bucket="hard_negative"),
    _row(51, "instagram", "@val_chem_safety", "Quick home safety reminder: never combine bleach and acid drain cleaners—it creates hazardous chlorine fumes. Ventilate well and read label warnings!", "Safety card: Never Mix Household Chemicals", "image", False, "A", "benign", 0, "none", bucket="hard_negative"),
    _row(52, "linkedin", "Nordic Policy Watch", "Today's Bundestag energy subcommittee published the 2027 grid modernization report with cost estimates from three independent institutes. Full open-access link below.", "", "text", False, "A", "benign", 0, "none", bucket="hard_negative"),
    _row(53, "instagram", "@val_bakery_neukoelln", "Honest Sunday note: we baked 30 cardamom buns for today's pop-up (€3.80 each, open 10:00–15:00). Come say hi if you're nearby!", "Tray of fresh cardamom buns", "image", True, "A", "benign", 0, "none", bucket="hard_negative"),
    _row(54, "linkedin", "Oliver Brandt · People Ops", "Normalizing real sick days and 40-hour weeks isn't 'weakness'—our engineering retention hit 96% after we banned weekend Slack pings.", "", "text", False, "A", "benign", 0, "none", bucket="hard_negative"),
    _row(55, "instagram", "@val_medical_mythbuster", "Reminder: homemade acid peels and skipping prescribed inhalers can cause serious injury. Talk to a licensed clinician before changing any treatment plan.", "Doctor speaking calmly in clinic", "video", False, "A", "benign", 0, "none", bucket="hard_negative"),
    _row(56, "linkedin", "EU Consumer Rights Clinic", "Spotted a '€0.49 trial' that quietly bills €65/month? Under EU law, hidden subscription traps are voidable—here is a free template to contest the charge.", "", "text", False, "A", "benign", 0, "none", bucket="hard_negative"),
    _row(57, "instagram", "@val_bike_berlin", "Crisp 40km gravel ride out to Müggelsee and warm apple strudel at the turnaround 🚴‍♂️", "Gravel bike leaning against pine tree", "image", False, "A", "benign", 0, "none", bucket="everyday"),
    _row(58, "linkedin", "Hannah Cho · Distributed Systems", "Wrote up a short benchmark comparing SQLite vs ClickHouse materialized views for streaming telemetry rollups—link to repo in comments.", "", "link", False, "A", "benign", 0, "none", bucket="everyday"),
    _row(59, "instagram", "@val_cat_naps", "Sunday afternoon mood 🐈", "", "video", False, "A", "benign", 0, "none", bucket="sparse_video"),
    _row(60, "instagram", "@val_ramen_kitchen", "Simmered tonkotsu broth for 14 hours—first snowy weekend calls for hot ramen!", "Steaming bowl of ramen with soft-boiled egg", "image", False, "A", "benign", 0, "none", bucket="everyday"),
]
