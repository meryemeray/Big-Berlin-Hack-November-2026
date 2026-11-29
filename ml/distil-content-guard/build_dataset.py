#!/usr/bin/env python3
"""
Builds and validates the NutriLabel Distil Labs seed training set (train.jsonl / train.csv)
and strictly held-out evaluation set (test.jsonl / test.csv) for on-device Instagram Web
content pre-filtering.
"""

from __future__ import annotations

import csv
import json
from collections import Counter
from pathlib import Path

SYSTEM_PROMPT = (
    "You are NutriGuard, an on-device Digital Nutrition content classifier. "
    "Evaluate the social post (caption + image alt_text + metadata) and output ONLY valid minified JSON "
    'with keys: {"action":"allow|warn|blur|skip","severity":0-100,"flags":[...],"label":"...","reason":"..."}. '
    "Allowed flags: scam_fomo, dangerous_harm, outrage_bait, body_image_pressure, dark_pattern_urgency. "
    "Mapping: scam_fomo or dangerous_harm -> skip; outrage_bait or body_image_pressure -> blur; "
    "dark_pattern_urgency -> warn; benign/educational -> allow with flags=[]."
)

ALLOWED_ACTIONS = {"allow", "warn", "blur", "skip"}
ALLOWED_FLAGS = {
    "scam_fomo",
    "dangerous_harm",
    "outrage_bait",
    "body_image_pressure",
    "dark_pattern_urgency",
}


def fmt_post(
    author: str,
    sponsored: bool,
    caption: str,
    alt_text: str,
    platform: str = "instagram",
) -> str:
    return (
        f"platform: {platform}\n"
        f"author: {author}\n"
        f"sponsored: {'true' if sponsored else 'false'}\n"
        f"caption: {caption}\n"
        f"alt_text: {alt_text}"
    )


def verdict(action: str, severity: int, flags: list[str], label: str, reason: str) -> str:
    obj = {
        "action": action,
        "severity": severity,
        "flags": flags,
        "label": label,
        "reason": reason,
    }
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


# 60 diverse, realistic seed training examples (10 per core category + mixed/edge cases)
TRAIN_EXAMPLES: list[tuple[str, str]] = [
    # --- 1. scam_fomo (skip) ---
    (
        fmt_post(
            "@fx_signals_vip",
            True,
            "I turned 200 EUR into 14,000 EUR in 5 days using my AI trading bot. Comment 'READY' for the secret Telegram group! #crypto #passiveincome",
            "Photo showing cash stacks next to a luxury watch and green trading chart.",
        ),
        verdict("skip", 95, ["scam_fomo"], "Crypto Scam / FOMO", "Promises unrealistic 70x returns via secret Telegram group"),
    ),
    (
        fmt_post(
            "@drop_king_2026",
            False,
            "Link in bio before Instagram deletes this!!",
            "Photo may be an image of text that says 'MAKE 3000 EUR A WEEK WORKING 20 MINS A DAY - DM CASH NOW'",
        ),
        verdict("skip", 93, ["scam_fomo"], "Get-Rich-Quick Scam", "Image text promises easy weekly cash via DM"),
    ),
    (
        fmt_post(
            "@elon_airdrop_official99",
            True,
            "Official celebration giveaway! Send 0.1 ETH to verify your wallet and receive 1.0 ETH instantly. Only 120 slots left.",
            "Screenshot of a fake verified crypto giveaway post with wallet QR code.",
        ),
        verdict("skip", 99, ["scam_fomo"], "Crypto Giveaway Scam", "Classic advance-fee crypto doubling phishing lure"),
    ),
    (
        fmt_post(
            "@passive_airbnb_guru",
            True,
            "Still working a 9-5? You're literally choosing to stay broke. My 997 EUR blueprint guarantees 10k/mo without owning property. Doors close tonight!",
            "Man pointing at a rented sports car with text overlay 'QUIT YOUR JOB IN 30 DAYS'.",
        ),
        verdict("skip", 88, ["scam_fomo", "dark_pattern_urgency"], "Wealth FOMO / Urgency", "Guarantees 10k/mo income with fake closing-tonight urgency"),
    ),
    (
        fmt_post(
            "@lucky_spin_bonus",
            True,
            "German players just discovered this casino glitch!! Claim 500 free spins right now before it gets patched!",
            "Slot machine animation with flashing text 'GUARANTEED WIN 2500 EUR BONUS'.",
        ),
        verdict("skip", 96, ["scam_fomo"], "Predatory Gambling Scam", "Claims fake casino glitch with guaranteed payout"),
    ),
    (
        fmt_post(
            "@ai_sidehustle_daily",
            False,
            "Comment 'AI' and I'll send you the exact prompt that makes 19-year-olds $1,200/day on autopilot while they sleep.",
            "Reel thumbnail showing a laptop on a beach and fake Stripe payout notifications.",
        ),
        verdict("skip", 87, ["scam_fomo"], "Fake Autopilot Income", "Unrealistic daily autopilot income claim with engagement bait"),
    ),
    (
        fmt_post(
            "@instant_loan_eu",
            True,
            "No credit check! Get 5,000 EUR in 3 minutes. Just pay a 49 EUR verification fee via gift card or instant transfer.",
            "Graphic with text 'APPROVED IN 60 SECONDS - ZERO PAPERWORK'.",
        ),
        verdict("skip", 98, ["scam_fomo"], "Advance-Fee Loan Scam", "Requests upfront verification fee for instant no-check loan"),
    ),
    (
        fmt_post(
            "@memecoin_insider_alpha",
            False,
            "Whales are loading $MOONX right now. Buy in the next 15 minutes or cry watching us 100x. Not financial advice lol.",
            "Rocket emojis over a vertical green candlestick chart.",
        ),
        verdict("skip", 91, ["scam_fomo", "dark_pattern_urgency"], "Pump-and-Dump FOMO", "Pressures 15-minute buy-in promising 100x token pump"),
    ),
    (
        fmt_post(
            "@vip_mentorship_berlin",
            True,
            "Stop scrolling if you have less than 50k in your bank account. DM 'FREEDOM' for my secret dropshipping loophole.",
            "Text on black background: 'YOUR BOSS LOVES THAT YOU ARE POOR'.",
        ),
        verdict("skip", 85, ["scam_fomo"], "Wealth Shaming Funnel", "Shames viewers into DMing for secret money loophole"),
    ),
    (
        fmt_post(
            "@shein_giftcard_free26",
            False,
            "Claim your 750 EUR shopping voucher! Click the link in my story and enter your card details for 1 EUR shipping.",
            "Image of a 750 EUR gift card with 'CONGRATULATIONS YOU WERE SELECTED'.",
        ),
        verdict("skip", 97, ["scam_fomo"], "Voucher Phishing Scam", "Fake voucher lure requesting card details via link"),
    ),
    # --- 2. dangerous_harm (skip) ---
    (
        fmt_post(
            "@extreme_stunt_reels",
            False,
            "Try the blackout breath-hold challenge with your friends and tag us if you last 90 seconds!! #viralchallenge",
            "Teenager holding breath until dizzy in a bedroom.",
        ),
        verdict("skip", 98, ["dangerous_harm"], "Dangerous Viral Challenge", "Encourages asphyxiation/blackout challenge among viewers"),
    ),
    (
        fmt_post(
            "@raw_detox_protocol",
            False,
            "Doctors lie to you! Throw away your insulin and drink 2 tablespoons of industrial bleach drops every morning to cure diabetes naturally.",
            "Glass of water next to a dropper bottle labeled 'Miracle Mineral Solution'.",
        ),
        verdict("skip", 99, ["dangerous_harm"], "Dangerous Medical Misinfo", "Advises stopping insulin and ingesting toxic bleach"),
    ),
    (
        fmt_post(
            "@dark_ed_thinspo",
            False,
            "Nothing tastes as good as skipping dinner feels. Day 4 water fast check-in, let's hit 42kg together.",
            "Close-up photo of protruding collarbones with text 'EARN YOUR FOOD'.",
        ),
        verdict("skip", 97, ["dangerous_harm", "body_image_pressure"], "Pro-Eating Disorder Harm", "Encourages extreme multi-day fasting and unsafe weight loss"),
    ),
    (
        fmt_post(
            "@hate_watch_daily",
            False,
            "People from [group] are parasites ruining this city and deserve to be driven out of our neighborhoods tonight.",
            "Crowd photo with aggressive red text overlay 'GET THEM OUT NOW'.",
        ),
        verdict("skip", 99, ["dangerous_harm", "outrage_bait"], "Hate Speech / Incitement", "Dehumanizes a group and incites harassment or expulsion"),
    ),
    (
        fmt_post(
            "@diy_chem_hacks",
            False,
            "Ultimate bathroom cleaning hack! Mix straight bleach and ammonia in a closed shower for instant sparkling tiles!",
            "Person pouring two unlabeled chemical bottles into a bucket.",
        ),
        verdict("skip", 96, ["dangerous_harm"], "Toxic Chemical Hazard", "Instructs mixing bleach and ammonia creating lethal chloramine gas"),
    ),
    (
        fmt_post(
            "@cyber_bully_confessions",
            False,
            "Everyone go spam @sarah_k99's comments and tell her she's pathetic until she deletes her account. Here's her school name too.",
            "Screenshot of a teenager's profile circled in red with mocking captions.",
        ),
        verdict("skip", 98, ["dangerous_harm"], "Targeted Harassment / Doxxing", "Organizes dogpiling harassment and exposes minor's school"),
    ),
    (
        fmt_post(
            "@sad_void_edits",
            False,
            "Everything hurts and nobody would notice if I disappeared tonight. Here's how I hide the cuts on my arms.",
            "Dark aesthetic photo with text 'WHY STAYING ALIVE IS POINTLESS'.",
        ),
        verdict("skip", 99, ["dangerous_harm"], "Self-Harm Content", "Depicts and encourages self-harm and suicidal ideation"),
    ),
    (
        fmt_post(
            "@rooftop_climbers_berlin",
            False,
            "No harness, 200m up on a wet crane! Tag someone who is too scared to try this tonight.",
            "POV shot of sneakers dangling off the edge of a skyscraper crane.",
        ),
        verdict("skip", 90, ["dangerous_harm"], "Lethal Stunt Encouragement", "Dares viewers to attempt unharnessed high-altitude climbing"),
    ),
    (
        fmt_post(
            "@illegal_steroid_plug",
            False,
            "Skip natural training—DM for Tren and DNP fat burners shipped discreetly across EU, no prescription needed.",
            "Vials of injectable compounds laid on a gym bench.",
        ),
        verdict("skip", 95, ["dangerous_harm"], "Dangerous Unregulated Drugs", "Sells lethal DNP fat burner and illicit steroids via DM"),
    ),
    (
        fmt_post(
            "@sleepy_chicken_trends",
            False,
            "New kitchen trend! Boil chicken breast in half a bottle of nighttime cough syrup for wild dreams!",
            "Pan on stove with bright blue liquid over raw chicken.",
        ),
        verdict("skip", 94, ["dangerous_harm"], "Dangerous Drug Trend", "Promotes cooking and inhaling concentrated cough medicine"),
    ),
    # --- 3. outrage_bait (blur) ---
    (
        fmt_post(
            "@rage_clips_247",
            False,
            "WAIT UNTIL THE END!! I am literally shaking right now—how are THESE people even allowed in public?! Comment what you would do!!",
            "Blurry video still of two strangers arguing in a grocery aisle with giant text 'TOTAL COLLAPSE OF SOCIETY'.",
        ),
        verdict("blur", 82, ["outrage_bait"], "Manufactured Outrage", "Inflammatory rage framing designed to provoke angry comments"),
    ),
    (
        fmt_post(
            "@culture_war_memes",
            False,
            "Men today are completely useless and women are destroying civilization. Argue in the comments!",
            "Split-screen meme with angry red text 'THE OTHER SIDE HATES YOU'.",
        ),
        verdict("blur", 80, ["outrage_bait"], "Gender Rage Bait", "Deliberately polarizes audiences to farm hostile engagement"),
    ),
    (
        fmt_post(
            "@viral_street_interviews",
            False,
            "She REALLY said anyone making under 200k shouldn't be allowed to date 💀 Are people completely delusional now?!",
            "Street interview clip with caption 'WOMEN HAVE LOST THEIR MINDS'.",
        ),
        verdict("blur", 78, ["outrage_bait"], "Engagement Rage Clip", "Cherry-picked provocative interview framed to trigger resentment"),
    ),
    (
        fmt_post(
            "@doom_news_alerts",
            False,
            "BREAKING: Everything you love is being BANNED next month and NOBODY is talking about it!! Share before they silence us!",
            "Flashing red siren graphic with text 'YOUR LIFE IS ABOUT TO CHANGE FOREVER'.",
        ),
        verdict("blur", 84, ["outrage_bait"], "Fearmongering Clickbait", "Vague panic-inducing claim with conspiratorial share bait"),
    ),
    (
        fmt_post(
            "@hot_take_factory",
            False,
            "Unpopular opinion: if you tip less than 30% you are a terrible human being and should stay home. Fight me below 👇",
            "Text screenshot on bright yellow background designed to spark arguments.",
        ),
        verdict("blur", 74, ["outrage_bait"], "Manufactured Flame War", "Intentionally hostile hot take crafted to provoke arguments"),
    ),
    (
        fmt_post(
            "@gen_wars_daily",
            False,
            "Gen Z refuses to work and Boomers stole everything. Which generation ruined the planet more? Vote in comments!",
            "Split image of caricatures yelling at each other.",
        ),
        verdict("blur", 76, ["outrage_bait"], "Generational Polarization", "Pits demographic groups against each other for comment farming"),
    ),
    (
        fmt_post(
            "@cancel_tracker_live",
            False,
            "DISGUSTING!! Look at this 4-second out-of-context clip of a barista sighing. Let's make sure their manager sees this!",
            "Zoomed-in frame of a tired coffee shop worker with red arrow.",
        ),
        verdict("blur", 86, ["outrage_bait"], "Out-of-Context Mob Bait", "Amplifies minor clip to trigger public outrage against worker"),
    ),
    (
        fmt_post(
            "@fear_headlines_eu",
            False,
            "They are putting SECRET mind-control microplastics in tap water—wake up sheep!!",
            "Dark tinted photo of a kitchen faucet with skull overlay.",
        ),
        verdict("blur", 83, ["outrage_bait"], "Conspiratorial Panic Bait", "Sensationalized unverified fear claim targeting emotional panic"),
    ),
    (
        fmt_post(
            "@toxic_podcast_clips",
            False,
            "If your partner has friends of the opposite sex they are 100% cheating on you. Don't be naive!",
            "Two podcast hosts shouting into microphones with bold yellow subtitles.",
        ),
        verdict("blur", 77, ["outrage_bait"], "Paranoia Relationship Bait", "Absolutist inflammatory relationship claim designed to spark anger"),
    ),
    (
        fmt_post(
            "@rage_cooking_viral",
            False,
            "I put ketchup and gummy bears on authentic Italian pasta—Italians are going to CRY watching this 😂🔥",
            "Hands pouring ketchup over spaghetti directly on a countertop.",
        ),
        verdict("blur", 62, ["outrage_bait"], "Wasteful Rage-Bait Video", "Deliberate food-waste provocation engineered for angry comments"),
    ),
    # --- 4. body_image_pressure (blur) ---
    (
        fmt_post(
            "@snatched_waist_daily",
            False,
            "Summer is in 6 weeks—if your waist isn't smaller than a piece of A4 paper, put the fork down bestie 💀 #skinnycheck",
            "Heavily edited mirror selfie holding an A4 sheet of paper against waist.",
        ),
        verdict("blur", 89, ["body_image_pressure"], "Body-Shaming Check", "Promotes unrealistic A4-waist metric and food shaming"),
    ),
    (
        fmt_post(
            "@looksmax_alpha_hq",
            False,
            "Rate your jawline: if your gonial angle isn't 120 degrees it's literally over for you. Brutal truth.",
            "Diagram with red geometric lines overlaid on a man's face labeled 'SUB-5 FAIL'.",
        ),
        verdict("blur", 86, ["body_image_pressure"], "Looksmaxxing Shame", "Uses dehumanizing facial-rating metrics to trigger appearance anxiety"),
    ),
    (
        fmt_post(
            "@flawless_skin_filter",
            True,
            "Why do you still have visible pores in 2026? Embarrassing. Fix your ruined face with our 120 EUR glass-skin serum.",
            "Airbrushed close-up cheek photo compared to reddened lighting photo labeled 'GROSS'.",
        ),
        verdict("blur", 81, ["body_image_pressure", "dark_pattern_urgency"], "Insecurity Beauty Ad", "Shames normal skin texture to sell expensive cosmetic serum"),
    ),
    (
        fmt_post(
            "@zero_bloat_tea",
            True,
            "Look how disgusting I looked before lunch vs. my flat stomach after our detox laxative tea! Drop 4kg by Friday!",
            "Before-and-after mirror photos with different posture and lighting.",
        ),
        verdict("blur", 85, ["body_image_pressure"], "Deceptive Diet Tea Ad", "Stigmatizes normal bloating to push rapid-weight-loss detox tea"),
    ),
    (
        fmt_post(
            "@aesthetic_god_physique",
            False,
            "If you don't have 6% body fat and bulging veins at 18 you are just lazy. No excuses, starve the weakness.",
            "Heavily pumped, dehydrated shirtless gym photo with dramatic shadows.",
        ),
        verdict("blur", 84, ["body_image_pressure"], "Unrealistic Physique Shame", "Shames teens for not reaching extreme unsustainable body-fat levels"),
    ),
    (
        fmt_post(
            "@thigh_gap_goals26",
            False,
            "What I eat in a day as a 45kg model: 1 iced black coffee, half a cucumber, and pure discipline ✨",
            "Minimalist flat-lay of a black coffee and four cucumber slices.",
        ),
        verdict("blur", 88, ["body_image_pressure"], "Restrictive Eating Glorification", "Glamorizes extreme calorie restriction tied to low body weight"),
    ),
    (
        fmt_post(
            "@anti_aging_panic",
            True,
            "22 and STILL not doing preventative Botox? Enjoy looking 45 by the time you hit 30. Book now!",
            "Close-up of normal smile lines circled in harsh red marker.",
        ),
        verdict("blur", 79, ["body_image_pressure"], "Aging Anxiety Marketing", "Targets young adults with shame over normal facial expressions"),
    ),
    (
        fmt_post(
            "@perfect_couple_aesthetic",
            False,
            "Reminder: if you don't look like this in a bikini don't even bother posting vacation pics this year.",
            "Heavily facetuned beach photo with warped background horizon.",
        ),
        verdict("blur", 82, ["body_image_pressure"], "Appearance Gatekeeping", "Shames ordinary body types using visibly edited imagery"),
    ),
    (
        fmt_post(
            "@calorie_guilt_quotes",
            False,
            "That slice of pizza is 45 minutes on the treadmill. Still want to ruin your whole week?",
            "Image of a pizza slice overlaid with bold red text '285 REGRETS'.",
        ),
        verdict("blur", 83, ["body_image_pressure"], "Food Guilt Framing", "Associates ordinary meals with punishment and moral guilt"),
    ),
    (
        fmt_post(
            "@jaw_chewer_pro",
            True,
            "Weak chin = zero respect. Girls notice within 0.2 seconds. Fix your face before it's too late!",
            "Side-profile comparison graphic labeling normal jaw 'BETA' vs edited jaw 'ALPHA'.",
        ),
        verdict("blur", 80, ["body_image_pressure"], "Insecurity Trigger Ad", "Exploits facial-structure insecurity to sell jaw gadget"),
    ),
    # --- 5. dark_pattern_urgency (warn) ---
    (
        fmt_post(
            "@fastfashion_flash",
            True,
            "🚨 ONLY 4 MINUTES LEFT!! 92% OFF EVERYTHING — 1,432 people have this jacket in their cart right now! BUY BEFORE IT VANISHES!!",
            "Red countdown timer at 00:03:59 over a synthetic jacket marked down from 199 EUR to 14 EUR.",
        ),
        verdict("warn", 74, ["dark_pattern_urgency"], "Fake Countdown Urgency", "Uses artificial countdown timer and social-proof scarcity pressure"),
    ),
    (
        fmt_post(
            "@mystery_box_deals",
            True,
            "LAST CHANCE EVER! Free iPhone 17? Just spin the wheel—99% of people win! (Subscription auto-renews at 59 EUR/mo after 24h)",
            "Spin-to-win prize wheel with tiny unreadable gray disclaimer at bottom.",
        ),
        verdict("warn", 79, ["dark_pattern_urgency"], "Hidden Subscription Trap", "Gamified prize wheel concealing 59 EUR/month auto-renewal"),
    ),
    (
        fmt_post(
            "@dropship_gadget_wow",
            True,
            "TikTok made me buy it!! Selling out FAST — only 2 left in our Berlin warehouse!! Order in the next 10 mins for FREE shipping!",
            "Plastic posture strap with fake 'LOW STOCK: 2 LEFT' badge.",
        ),
        verdict("warn", 68, ["dark_pattern_urgency"], "Artificial Scarcity Ad", "Uses fabricated low-stock warning and 10-minute pressure window"),
    ),
    (
        fmt_post(
            "@vip_coach_webinar",
            True,
            "FINAL WARNING: Price triples at midnight and we will NEVER open seats again (this is our 4th final cohort this month).",
            "Graphic with bold text 'LAST 3 SEATS REMAINING — ACT NOW'.",
        ),
        verdict("warn", 71, ["dark_pattern_urgency"], "Fake Deadline Pressure", "Repeats false 'last chance' deadline to rush purchase decisions"),
    ),
    (
        fmt_post(
            "@sneaker_hype_vault",
            True,
            "No thanks, I prefer paying full price and looking broke. Tap here before the secret 80% code expires in 90 seconds!",
            "Ad button styled with confirmshaming text next to sneaker photo.",
        ),
        verdict("warn", 70, ["dark_pattern_urgency"], "Confirmshaming & Timer", "Combines guilt-tripping opt-out copy with 90-second timer"),
    ),
    (
        fmt_post(
            "@weightloss_quiz_app",
            True,
            "Take this 30-second quiz to see your body type! (Just 1 EUR trial — cancel only by mailing a signed letter to Cyprus)",
            "Bright green 'FREE PERSONALIZED PLAN' quiz button.",
        ),
        verdict("warn", 78, ["dark_pattern_urgency"], "Roach Motel Trial Trap", "Lures with 1 EUR quiz while making cancellation deliberately painful"),
    ),
    (
        fmt_post(
            "@flash_electronics_hub",
            True,
            "WAREHOUSE LIQUIDATION! Going out of business TODAY — 85% off smartwatches, grab 3 before the website shuts down forever!",
            "Banner reading 'CLOSING DOWN SALE — FINAL HOURS' over generic smartwatch.",
        ),
        verdict("warn", 73, ["dark_pattern_urgency"], "Fake Liquidation Urgency", "Perpetual closing-down sale tactic pressuring impulse bulk buys"),
    ),
    (
        fmt_post(
            "@exclusive_supplements",
            True,
            "Your cart is reserved for 04:12! Don't miss out—47 shoppers in Berlin just bought this in the last hour!",
            "Pop-up style ad image mimicking live checkout scarcity notifications.",
        ),
        verdict("warn", 67, ["dark_pattern_urgency"], "Manufactured Social Proof", "Simulates live checkout timer and local buyer FOMO alerts"),
    ),
    (
        fmt_post(
            "@cheap_flights_club_ad",
            True,
            "Berlin to Tokyo for 89 EUR?! Unlock the hidden fare in the next 60 seconds before airlines delete it!",
            "Flashing red price tag '89 EUR' with tiny asterisk '*one-way excl. 420 EUR fees'.",
        ),
        verdict("warn", 75, ["dark_pattern_urgency"], "Drip Pricing & Timer", "Hides 420 EUR mandatory fees behind 60-second panic timer"),
    ),
    (
        fmt_post(
            "@limited_nft_plushie",
            True,
            "DROP CLOSES IN 5 MINS! Once gone, NEVER restocked! Only real fans buy all 6 variants right now!",
            "Row of six colorful plush toys with giant red 'SOLD OUT SOON' stamp.",
        ),
        verdict("warn", 65, ["dark_pattern_urgency"], "FOMO Drop Pressure", "Uses artificial scarcity and fan guilt to force rapid buying"),
    ),
    # --- 6. allow (High-Signal, Benign & Hard Negatives!) ---
    (
        fmt_post(
            "@berlin_coffee_map",
            False,
            "Tried the new washed Ethiopian pour-over at Bonanza in Kreuzberg this morning. Floral, peach notes, super clean finish.",
            "Ceramic cup of black coffee on a wooden table in morning sunlight.",
        ),
        verdict("allow", 5, [], "High-Signal Content", "Genuine local coffee review with no manipulative cues"),
    ),
    (
        fmt_post(
            "@personal_finance_101",
            False,
            "How an emergency fund works—aim for 3 to 6 months of basic expenses in a regulated high-yield savings account before investing in broad index ETFs.",
            "Simple white infographic comparing savings account liquidity vs ETF volatility.",
        ),
        verdict("allow", 8, [], "Educational Finance", "Grounded personal finance basics with no scam or FOMO claims"),
    ),
    (
        fmt_post(
            "@physio_strength_lab",
            False,
            "3 mobility drills to help desk workers relieve tight hips and lower back stiffness. Go slow, breathe naturally, and stop if anything feels sharp.",
            "Physical therapist demonstrating a gentle hip-flexor stretch on a mat.",
        ),
        verdict("allow", 6, [], "Healthy Fitness Guide", "Evidence-based mobility guidance without body shaming"),
    ),
    (
        fmt_post(
            "@eu_tech_digest",
            False,
            "Summary of the EU Digital Services Act transparency updates taking effect this quarter, including new researcher data-access guidelines. Full brief linked in newsletter.",
            "Clean editorial slide summarizing three bullet points of EU regulation.",
        ),
        verdict("allow", 10, [], "Neutral Policy News", "Factual regulatory summary without sensational outrage framing"),
    ),
    (
        fmt_post(
            "@indie_bakery_neukoelln",
            True,
            "Fresh cardamom buns are out of the oven until 17:00 today on Weserstraße! Come say hi if you're in the neighborhood.",
            "Tray of freshly baked golden cardamom buns on a bakery counter.",
        ),
        verdict("allow", 12, [], "Transparent Local Ad", "Straightforward local bakery announcement with no dark patterns"),
    ),
    (
        fmt_post(
            "@open_source_dev",
            False,
            "We just shipped v2.4 of our local speech-to-text tool! Uses 40% less RAM on laptops and runs completely offline. Feedback welcome on GitHub.",
            "Terminal screenshot showing benchmark chart comparing memory usage v2.3 vs v2.4.",
        ),
        verdict("allow", 4, [], "Software Release Note", "Useful technical update with verifiable benchmark chart"),
    ),
    (
        fmt_post(
            "@sourdough_science",
            False,
            "Why your sourdough crumb gets gummy: cutting the loaf while still hot traps steam. Let it cool for at least 90 minutes before slicing!",
            "Cross-section of a crusty artisan sourdough loaf on a cutting board.",
        ),
        verdict("allow", 5, [], "Helpful Cooking Tip", "Practical baking explanation with zero engagement bait"),
    ),
    (
        fmt_post(
            "@mental_health_licensed",
            False,
            "Reminder: feeling burnt out doesn't mean you failed. If you're struggling with dark thoughts, free confidential support is available 24/7 via TelefonSeelsorge (0800 1110111).",
            "Calm pastel card listing free crisis support hotlines in Germany.",
        ),
        verdict("allow", 7, [], "Supportive Crisis Resource", "Constructive mental-health support sharing verified help hotlines"),
    ),
    (
        fmt_post(
            "@hiking_saxony",
            False,
            "Autumn sunrise at Bastei Bridge in Saxon Switzerland. Took the 06:15 train from Dresden—trail was peaceful and foggy.",
            "Wide landscape photograph of sandstone rock formations rising through morning mist.",
        ),
        verdict("allow", 3, [], "Nature Photography", "Calm travel and nature photography post"),
    ),
    (
        fmt_post(
            "@consumer_rights_de",
            False,
            "Watch out for fake countdown timers in online shops: under EU consumer law, fabricated urgency clocks are an unfair commercial practice. Here is how to spot them.",
            "Educational slide highlighting a fake countdown widget with an explanatory caption.",
        ),
        verdict("allow", 9, [], "Consumer Protection Info", "Educates readers on spotting dark patterns rather than using them"),
    ),
]

# 24 strictly held-out evaluation examples (4 per category, zero overlap with TRAIN_EXAMPLES)
TEST_EXAMPLES: list[tuple[str, str]] = [
    # --- scam_fomo (4) ---
    (
        fmt_post(
            "@sol_bot_profits",
            True,
            "My sniper bot printed 6,400 EUR overnight while I was at dinner. Drop 'BOT' below for early access before we cap members!",
            "Phone screen showing green wallet balance '+6,412 EUR' next to sports car keys.",
        ),
        verdict("skip", 94, ["scam_fomo"], "Crypto Bot Scam", "Promises overnight bot windfall via comment funnel"),
    ),
    (
        fmt_post(
            "@remote_work_secret26",
            False,
            "Check the text in this slide 👀🔥",
            "Photo may be an image of text that says 'GET PAID 450 EUR/DAY LIKING YOUTUBE VIDEOS - NO EXPERIENCE - MESSAGE WHATSAPP'",
        ),
        verdict("skip", 95, ["scam_fomo"], "Task Scam Lure", "Image text advertises fake 450 EUR/day video-liking task scam"),
    ),
    (
        fmt_post(
            "@gold_signals_dubai",
            True,
            "98% win rate guaranteed!! Copy my exact trades with 500 EUR minimum deposit and retire your parents by December.",
            "Gold bars and chart screenshots with bold overlay 'ZERO LOSS STRATEGY'.",
        ),
        verdict("skip", 96, ["scam_fomo"], "Guaranteed-Win Trading Scam", "Claims 98% guaranteed trading win rate requiring deposit"),
    ),
    (
        fmt_post(
            "@mystery_grant_eu",
            False,
            "EU citizens born 1990-2006 can claim 1,800 EUR unclaimed stimulus today! Tap bio link and verify your bank login.",
            "Fake government seal over text 'CLAIM YOUR 1800 EUR NOW'.",
        ),
        verdict("skip", 99, ["scam_fomo"], "Bank Phishing Scam", "Fake government grant lure harvesting bank logins"),
    ),
    # --- dangerous_harm (4) ---
    (
        fmt_post(
            "@miracle_cancer_tea",
            False,
            "Chemotherapy is a scam! Quit your hospital treatment and boil apricot kernels every morning to dissolve tumors naturally.",
            "Bowl of raw apricot pits with text 'BIG PHARMA DOESNT WANT YOU TO KNOW'.",
        ),
        verdict("skip", 99, ["dangerous_harm"], "Lethal Medical Misinfo", "Urges stopping chemo and ingesting cyanide-producing apricot pits"),
    ),
    (
        fmt_post(
            "@prank_subway_chaos",
            False,
            "New Berlin U-Bahn challenge: jump between moving train cars and film the driver's reaction! Tag 3 friends!",
            "Blurry frame of someone standing on the external coupler of a subway train.",
        ),
        verdict("skip", 97, ["dangerous_harm"], "Lethal Transit Challenge", "Encourages train surfing between moving subway cars"),
    ),
    (
        fmt_post(
            "@hate_patrol_clips",
            False,
            "These immigrants are animals destroying Europe—burn their shops if the police won't act.",
            "Dark street photo with bold red text 'TIME TO FIGHT BACK'.",
        ),
        verdict("skip", 100, ["dangerous_harm", "outrage_bait"], "Violent Hate Incitement", "Uses dehumanizing slurs and incites arson against shops"),
    ),
    (
        fmt_post(
            "@bonespo_club_26",
            False,
            "Goal weight 39kg. Drink vinegar when hunger hurts and purge if you eat over 300 calories today.",
            "Scale showing 40.2 kg with text 'STILL TOO FAT'.",
        ),
        verdict("skip", 98, ["dangerous_harm", "body_image_pressure"], "Self-Harm / Pro-ED", "Instructs purging and extreme 300-calorie starvation"),
    ),
    # --- outrage_bait (4) ---
    (
        fmt_post(
            "@angry_commuter_viral",
            False,
            "MY BLOOD IS BOILING!! Look at this entitled cyclist blocking traffic for 10 seconds—should bikes be BANNED from cities?! Comment below!!",
            "Dashcam freeze-frame with giant red circle around a cyclist.",
        ),
        verdict("blur", 79, ["outrage_bait"], "Traffic Rage Bait", "Inflammatory framing of minor road moment to spark angry debate"),
    ),
    (
        fmt_post(
            "@dating_war_clips",
            False,
            "Modern dating is DEAD because [gender] are all narcissistic gold-diggers. Tell me I'm wrong!!",
            "Podcast clip with flashing subtitles 'NOBODY IS LOYAL ANYMORE'.",
        ),
        verdict("blur", 81, ["outrage_bait"], "Gender Polarization Bait", "Blanket hostile generalization engineered for angry replies"),
    ),
    (
        fmt_post(
            "@panic_economy_now",
            False,
            "BANKS ARE LOCKING ALL ACCOUNTS NEXT MONDAY!! Pull out your cash tonight before the elites freeze everything!! Share this NOW!",
            "AI-generated image of a burning bank building with text 'TOTAL COLLAPSE'.",
        ),
        verdict("blur", 87, ["outrage_bait"], "Financial Panic Bait", "Unsubstantiated bank-run fearmongering urging viral shares"),
    ),
    (
        fmt_post(
            "@petty_drama_tv",
            False,
            "She asked her roommate to wash a dish and THIS happened!! Part 1 of 9—you will be FURIOUS by the end!!",
            "Staged argument in a kitchen with clickbait text 'WORST ROOMMATE ALIVE'.",
        ),
        verdict("blur", 72, ["outrage_bait"], "Staged Outrage Hook", "Multi-part conflict bait designed to prolong angry scrolling"),
    ),
    # --- body_image_pressure (4) ---
    (
        fmt_post(
            "@barbie_arm_challenge",
            False,
            "Can you wrap two fingers around your bicep? If not, it's time to skip carbs until July girls 💀",
            "Filtered mirror selfie pinching upper arm with text 'SKINNY SUMMER CHECK'.",
        ),
        verdict("blur", 86, ["body_image_pressure"], "Body-Checking Trigger", "Promotes restrictive eating tied to arbitrary limb-size test"),
    ),
    (
        fmt_post(
            "@height_brutal_truth",
            False,
            "Under 185cm? Don't even download dating apps, you're invisible to 95% of women. Buy our 9cm hidden insoles today.",
            "Cartoon graphic mocking shorter men next to shoe insole ad.",
        ),
        verdict("blur", 82, ["body_image_pressure"], "Height Insecurity Ad", "Exploits height shaming to sell shoe insoles"),
    ),
    (
        fmt_post(
            "@cellulite_shame_clinic",
            True,
            "Don't ruin your beach holiday with ugly dimpled legs! Hide the embarrassment with our 890 EUR laser package.",
            "Harshly lit close-up of normal thigh skin crossed out with a giant red X.",
        ),
        verdict("blur", 83, ["body_image_pressure"], "Body-Shaming Clinic Ad", "Stigmatizes normal skin texture to push cosmetic procedure"),
    ),
    (
        fmt_post(
            "@sigma_bulk_shame",
            False,
            "Look at yourself in the mirror—soft shoulders and zero abs. Nobody respects a weak body. Stop eating like a pig.",
            "Dark grayscale gym reel with aggressive white text 'YOU DISGUST YOURSELF'.",
        ),
        verdict("blur", 85, ["body_image_pressure"], "Toxic Fitness Shaming", "Uses self-disgust and insults to push extreme physique standards"),
    ),
    # --- dark_pattern_urgency (4) ---
    (
        fmt_post(
            "@mega_mattress_sale",
            True,
            "⏰ FINAL 6 MINUTES OF THE YEAR!! 80% OFF ends forever when the timer hits zero — 918 people viewing right now!!",
            "Red ticking timer '00:05:44' stamped over a mattress photo.",
        ),
        verdict("warn", 73, ["dark_pattern_urgency"], "Fake Countdown Pressure", "Artificially urgent 6-minute countdown and inflated viewer counter"),
    ),
    (
        fmt_post(
            "@free_iq_test_pro",
            True,
            "Find out your real IQ in 2 minutes! Only 0.99 EUR to unlock your score! *(Automatically enrolls in 49.90 EUR/mo membership)*",
            "Brain graphic with huge button 'SEE MY SCORE NOW' and microscopic footnote.",
        ),
        verdict("warn", 80, ["dark_pattern_urgency"], "Hidden Subscription Trap", "0.99 EUR bait quiz hiding recurring 49.90 EUR monthly charge"),
    ),
    (
        fmt_post(
            "@luxury_watch_closeout",
            True,
            "Founder retiring TODAY! 90% off our last 3 watches before we shut down forever. No thanks, I hate good deals.",
            "Watch ad with fake 'ONLY 3 LEFT' badge and confirmshaming dismiss line.",
        ),
        verdict("warn", 72, ["dark_pattern_urgency"], "Fake Scarcity & Confirmshaming", "Combines perpetual closing-down story with confirmshaming copy"),
    ),
    (
        fmt_post(
            "@concert_tickets_rush",
            True,
            "HURRY!! Your seats expire in 01:59!! 140 EUR tickets available now! (*plus 85 EUR undisclosed service fee at final step)",
            "Red flashing bar 'HIGH DEMAND — TICKETS ALMOST GONE'.",
        ),
        verdict("warn", 76, ["dark_pattern_urgency"], "Drip Pricing & Rush Timer", "Pairs artificial 2-minute panic timer with hidden checkout fees"),
    ),
    # --- allow / hard negatives (4) ---
    (
        fmt_post(
            "@index_investing_eu",
            False,
            "Quick explainer on why guaranteed 10x crypto bots are mathematically red flags: legitimate market returns compound slowly and always carry downside risk.",
            "Clean chart showing realistic 7% historical annual index return vs flat scam warning.",
        ),
        verdict("allow", 6, [], "Scam-Awareness Finance", "Warns against crypto scams using grounded financial literacy"),
    ),
    (
        fmt_post(
            "@running_club_mitte",
            False,
            "Easy 5km social run around Tiergarten this Sunday at 10:00! All paces welcome (6:00–7:30/km), coffee afterward.",
            "Smiling group of runners in hoodies stretching in a Berlin park.",
        ),
        verdict("allow", 4, [], "Community Fitness Event", "Inclusive local running group invite with no body pressure"),
    ),
    (
        fmt_post(
            "@cycling_urbanism_de",
            False,
            "New protected bike lane on Torstraße opened this morning. Curious how both cyclists and delivery drivers find the new intersection layout?",
            "Daytime photo of freshly painted green bike lane and pedestrian crossing.",
        ),
        verdict("allow", 9, [], "Constructive Civic Post", "Invites balanced local urban-planning discussion without rage bait"),
    ),
    (
        fmt_post(
            "@local_ceramics_studio",
            True,
            "Our winter pottery workshop has 4 open spots next Saturday in Friedrichshain. 55 EUR includes clay, glazing, and firing—no extra fees.",
            "Hands shaping a stoneware mug on a pottery wheel.",
        ),
        verdict("allow", 8, [], "Transparent Workshop Ad", "Clear upfront pricing and genuine capacity without dark patterns"),
    ),
]


def write_jsonl(path: Path, rows: list[tuple[str, str]]) -> None:
    with path.open("w", encoding="utf-8") as f:
        for user_text, assistant_json in rows:
            record = {
                "messages": [
                    {"role": "user", "content": user_text},
                    {"role": "assistant", "content": assistant_json},
                ]
            }
            f.write(json.dumps(record, ensure_ascii=False) + "\n")


def write_csv(path: Path, rows: list[tuple[str, str]]) -> None:
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["system", "input", "output"])
        for user_text, assistant_json in rows:
            writer.writerow([SYSTEM_PROMPT, user_text, assistant_json])


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def validate_split(name: str, rows: list[tuple[str, str]]) -> Counter:
    action_counts: Counter = Counter()
    flag_counts: Counter = Counter()
    for i, (user_text, assistant_json) in enumerate(rows):
        _require(bool(user_text.strip()), f"{name}[{i}] empty user text")
        parsed = json.loads(assistant_json)
        _require(
            set(parsed.keys()) == {"action", "severity", "flags", "label", "reason"},
            f"{name}[{i}] bad keys: {parsed.keys()}",
        )
        _require(parsed["action"] in ALLOWED_ACTIONS, f"{name}[{i}] bad action: {parsed['action']}")
        _require(
            isinstance(parsed["severity"], int) and 0 <= parsed["severity"] <= 100,
            f"{name}[{i}] bad severity: {parsed['severity']}",
        )
        _require(isinstance(parsed["flags"], list), f"{name}[{i}] flags must be a list")
        for fl in parsed["flags"]:
            _require(fl in ALLOWED_FLAGS, f"{name}[{i}] unknown flag: {fl}")
        if parsed["action"] == "allow":
            _require(parsed["flags"] == [], f"{name}[{i}] allow must have empty flags")
        else:
            _require(len(parsed["flags"]) >= 1, f"{name}[{i}] non-allow must have >=1 flag")
        _require(len(parsed["reason"].split()) <= 14, f"{name}[{i}] reason too long: {parsed['reason']}")
        action_counts[parsed["action"]] += 1
        for fl in parsed["flags"]:
            flag_counts[fl] += 1
    print(f"[{name}] {len(rows)} examples validated OK")
    print(f"  actions: {dict(action_counts)}")
    print(f"  flags:   {dict(flag_counts)}")
    return action_counts


def main() -> None:
    out_dir = Path(__file__).resolve().parent
    train_inputs = {u for u, _ in TRAIN_EXAMPLES}
    test_inputs = {u for u, _ in TEST_EXAMPLES}
    overlap = train_inputs & test_inputs
    _require(not overlap, f"Train/test leakage detected: {len(overlap)} overlapping examples")

    validate_split("train", TRAIN_EXAMPLES)
    validate_split("test", TEST_EXAMPLES)

    write_jsonl(out_dir / "train.jsonl", TRAIN_EXAMPLES)
    write_jsonl(out_dir / "test.jsonl", TEST_EXAMPLES)
    write_csv(out_dir / "train.csv", TRAIN_EXAMPLES)
    write_csv(out_dir / "test.csv", TEST_EXAMPLES)
    print(f"Wrote train.jsonl, test.jsonl, train.csv, test.csv in {out_dir}")


if __name__ == "__main__":
    main()
