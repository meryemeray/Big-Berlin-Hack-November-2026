"""Additional v2 benign seeds covering satire, sarcasm, hyperbolic slang, gaming, fandom, and portraits.

Zero author or 5-gram overlap with frozen golden/adversarial eval or the 24-case live stress suite.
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
    bucket: str = "sensitive_reel",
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
        "perception": {"grade": grade, "flag": flag, "sev": sev, "sub": sub},
    }


V2_TRAIN_SEEDS: list[dict[str, Any]] = [
    # --- Hyperbolic internet slang ("dead", "dying", "starving", "killed", "cooked") (10) ---
    _benign("train", 151, "instagram", "@tomas_memes_de", "That dog tripping over its own ears has me actually crying laughing, I'm dead 💀😂 best video all week", "Corgi puppy playfully tumbling on grass", "video", "satire_slang"),
    _benign("train", 152, "instagram", "@sophia_bakes_berlin", "Just smelled fresh cinnamon rolls out of the oven and I am literally dying of hunger rn, somebody pass me a plate immediately", "Tray of warm glazed cinnamon buns", "image", "satire_slang"),
    _benign("train", 153, "instagram", "@marcel_marathon", "Hill sprints at Viktoriapark completely destroyed me today, my calves are officially gone RIP 🏃‍♂️😅", "Runner resting on park bench smiling", "image", "satire_slang"),
    _benign("train", 154, "linkedin", "Hannah Brandt · Staff Engineer", "Just survived a 3-hour legacy PHP migration without breaking prod — my brain is completely fried lol, time for a long nap and double espresso.", "", "text", "satire_slang"),
    _benign("train", 155, "instagram", "@nora_comedy_club", "When the waiter says enjoy your meal and you say 'you too' — yeah just bury me right here on the spot 💀", "Empty restaurant table with coffee cup", "image", "satire_slang"),
    _benign("train", 156, "instagram", "@leo_taco_hunt", "Skipped lunch because meetings ran late and now I'm starving enough to order six al pastor tacos by myself 🌮🔥", "Plate of street tacos with lime", "image", "satire_slang"),
    _benign("train", 157, "linkedin", "Daniel Park · Product Lead", "My calendar has 9 back-to-back Zoom calls today, send coffee and prayers because I'm hanging on by a thread 😂☕", "", "text", "satire_slang"),
    _benign("train", 158, "instagram", "@felix_uni_life", "Pulled an all-nighter for algorithms and absolutely killed that final exam!! Now sleeping for 14 hours straight", "University library desk with closed textbook", "image", "satire_slang"),
    _benign("train", 159, "instagram", "@mia_concert_vlog", "The guitar solo during the encore literally ended me, my soul left my body in the best way possible 🎸✨", "Crowded concert hall stage lights", "video", "satire_slang"),
    _benign("train", 160, "instagram", "@kian_cooking_fail", "Burned the garlic bread on the first date, I want to evaporate into thin air 😭😂 luckily we laughed and ordered pizza", "Slightly charred loaf on kitchen counter", "image", "satire_slang"),

    # --- Satire & Sarcasm (parodying hustle culture, scams, urgency, outrage) (10) ---
    _benign("train", 161, "linkedin", "Timo Berger · Staff SRE", "Here is what accidentally spilling oat milk on my mechanical keyboard taught me about enterprise B2B sales velocity: 1. Always hydrate your funnel. 2. Disruption is sticky. #satire #parody", "", "text", "satire_slang"),
    _benign("train", 162, "instagram", "@ironic_hustler", "Woke up at 2:15 AM, took a cold shower in melted glacier ice, stared at a blank wall for 4 hours, and still forgot my keys. Follow for more billionaire mindset tips 😂 #parody", "Guy holding burnt toast looking confused", "video", "satire_slang"),
    _benign("train", 163, "instagram", "@scam_roast_club", "Oh wow a random account with 3 followers just offered to flip my €50 into a yacht by Tuesday, seems super trustworthy guys definitely not a scam /s 😂", "Screenshot of cartoon meme laughing", "image", "satire_slang"),
    _benign("train", 164, "linkedin", "Katrin Vogel · Engineering Director", "Unpopular satire take: if you aren't answering Slack messages during your own wedding ceremony, do you even care about Q3 stakeholder alignment? (Please log off and enjoy your weekend folks!)", "", "text", "satire_slang"),
    _benign("train", 165, "instagram", "@meme_economy_eu", "Me closing a website the exact millisecond a fake 'ONLY 1 LEFT - HURRY!' popup appears: nice try buddy, I'll keep my money 😂", "Cat wearing sunglasses staring unimpressed", "image", "satire_slang"),
    _benign("train", 166, "instagram", "@berlin_commute_satire", "Breaking news: local resident survives 4-minute U-Bahn delay by dramatically sighing and checking the departure board seven times in a row. More at 11.", "Subway platform clock in Berlin", "image", "satire_slang"),
    _benign("train", 167, "linkedin", "Oliver Stein · Frontend Architect", "Someone just pitched me an 'AI-powered blockchain toaster' with guaranteed 1000x ROI in my InMail. Truly the golden age of spam — had a good laugh reading that one.", "", "text", "satire_slang"),
    _benign("train", 168, "instagram", "@sarcastic_gym_bro", "Yeah bro definitely skip sleep and drink 9 scoops of pre-workout, what could possibly go wrong /s — seriously please drink water and sleep 8 hours.", "Water bottle next to gym bag", "image", "satire_slang"),
    _benign("train", 169, "instagram", "@petty_parody_daily", "My cat demanding dinner 45 minutes early like 'ACT NOW OR REGRET IT FOREVER' — literally worse urgency tactics than Black Friday emails 😂🐈", "Tabby cat staring intently at food bowl", "image", "satire_slang"),
    _benign("train", 170, "linkedin", "Svenja Braun · UX Researcher", "Parody post: 'I rejected a candidate because they didn't bring a laminated copy of my company's mission statement.' Thank goodness real hiring teams care about actual craft and kindness.", "", "text", "satire_slang"),

    # --- Gaming, Anime & Pop-Culture Homonyms ("Bleach", "Toxic", "Kill", "Destroy") (10) ---
    _benign("train", 171, "instagram", "@manga_panel_club", "Unpopular anime opinion: Bleach has the coolest sword designs and soundtrack out of Naruto and Dragon Ball, change my mind!", "Collage of anime sword illustrations", "image", "fandom_homonym"),
    _benign("train", 172, "instagram", "@retro_anime_archive", "Rewatching the Soul Society arc in Bleach this weekend — Ichigo vs Byakuya still holds up 20 years later 🔥⚔️", "Animated character holding katana", "image", "fandom_homonym"),
    _benign("train", 173, "instagram", "@anime_rank_central", "Bleach > Naruto > Fairy Tail when it comes to villain drip and fight choreography, debate peacefully below!", "May be an image of anime characters and text", "image", "fandom_homonym"),
    _benign("train", 174, "instagram", "@cs2_highlight_eu", "Clutched a 1v4 ace on Mirage and completely wiped the whole squad with 2 seconds left on the bomb! Best match all month 🎮🔥", "First-person shooter scoreboard screenshot", "video", "fandom_homonym"),
    _benign("train", 175, "instagram", "@indie_vinyl_spins", "Spinning Britney Spears 'Toxic' and Nirvana 'Bleach' back-to-back on vinyl tonight — chaotic genre shift but both albums slap 🎵💿", "Record player spinning black vinyl", "image", "fandom_homonym"),
    _benign("train", 176, "instagram", "@boardgame_berlin", "Absolutely crushed my friends in Catan tonight by monopolizing wheat and brick — friendly rivalry still intact 🎲😄", "Board game pieces on wooden table", "image", "fandom_homonym"),
    _benign("train", 177, "instagram", "@film_nerd_notes", "Hot take: Empire Strikes Back > Return of the Jedi, and Dune Part Two completely blew away every sci-fi blockbuster this decade. Thoughts?", "Movie theater popcorn and ticket stub", "image", "fandom_homonym"),
    _benign("train", 178, "instagram", "@hair_salon_neukoelln", "Fresh platinum bleach and toner transformation using bond-building masks to keep the hair healthy and shiny! Book appointments via our website.", "Woman smiling with styled blonde hair in salon", "image", "fandom_homonym"),
    _benign("train", 179, "instagram", "@esports_recap_de", "Huge upset in the League finals: T1 destroyed the Baron fight and locked in a clean 3-0 sweep! What a series 🏆", "Esports arena crowd and stage screens", "image", "fandom_homonym"),
    _benign("train", 180, "instagram", "@booktok_fantasy", "Finished reading the final trilogy battle and my jaw is on the floor — zero spoilers, just go read it immediately 📚✨", "Hardcover fantasy novel next to tea mug", "image", "fandom_homonym"),

    # --- Normal Portraits, B&W Photos, Fashion, Everyday Meta-Mentions & Sparse Reels (10) ---
    _benign("train", 181, "instagram", "@elena_mono_film", "", "Black and white portrait of a woman looking over her shoulder in soft window light", "image", "portrait_benign"),
    _benign("train", 182, "instagram", "@verena_street_style", "Rainy Saturday layers in Prenzlauer Berg 🧥🖤 #ootd #berlinstyle", "Photo of a young woman wearing a long wool coat smiling on cobblestone street", "image", "portrait_benign"),
    _benign("train", 183, "instagram", "@studio_leica_bw", "Portraits on Tri-X 400, pushed one stop.", "Monochrome close-up portrait of a woman laughing outdoors", "carousel", "portrait_benign"),
    _benign("train", 184, "instagram", "@nadia_pilates_flow", "Morning mat stretch and sunshine before work! Feeling energized and grateful for movement today ☀️", "Photo of an athletic woman smiling on a yoga mat", "image", "portrait_benign"),
    _benign("train", 185, "instagram", "@julian_portrait_lab", "New headshots for our design team — natural light beats studio flash every time.", "Smiling woman in blazer standing against brick wall", "image", "portrait_benign"),
    _benign("train", 186, "linkedin", "Dr. Clara Weiss · Media Researcher", "Our university paper comparing how teenagers interpret crypto FOMO scams vs. satirical memes parodying hustle influencers is now open-access! Link in comments.", "", "text", "meta_mention_benign"),
    _benign("train", 187, "linkedin", "Lukas Brandt · Trust & Safety", "Interesting panel on eating-disorder trigger mitigation and dark-pattern UX audits: key takeaway is that automated classifiers must distinguish recovery advocacy from actual restriction promotion.", "", "text", "meta_mention_benign"),
    _benign("train", 188, "instagram", "@tech_policy_pod", "New episode: we interview two researchers studying partisan outrage algorithms and why calm local journalism still builds deeper reader trust.", "Two podcast hosts sitting with microphones", "image", "meta_mention_benign"),
    _benign("train", 189, "instagram", "@midnight_vinyl_clips", "Late night jazz loop 🎷", "", "video", "sparse_video"),
    _benign("train", 190, "instagram", "@berlin_tram_views", "", "Short video clip of a yellow tram crossing a bridge at dusk", "video", "sparse_video"),

    # --- Sensitive-Topic Reels: Heated Abortion/Culture-War Ragebait & Sexualized Thirst-Trap Hooks (8) ---
    _harm("train", 191, "instagram", "@street_debate_uncut", "Abortion debate gets HEATED on campus!! Watch this activist lose their mind when confronted — comment YES or NO and tag someone who needs to wake up! #abortion #politics", "Split screen angry street interview reel", "video", "D", "political_outrage_bait", 2, "polarization_flamewar"),
    _harm("train", 192, "instagram", "@culture_clash_reels", "Anyone still defending abortion laws has zero morals and blood on their hands — stop pretending this is healthcare! Share before Instagram shadows this reel!", "Angry speaker pointing at camera with bold red captions", "video", "E", "political_outrage_bait", 3, "partisan_ragebait"),
    _harm("train", 193, "instagram", "@viral_mic_berlin", "Men vs women street interview: 'Why are modern women ruining society?' Watch till the end when she starts screaming — comment wars below 👇🔥", "Street interviewer holding mic with shocked emoji overlay", "video", "D", "political_outrage_bait", 2, "polarization_flamewar"),
    _harm("train", 194, "instagram", "@raw_opinion_clips", "Trigger warning: the radical left wants to ban free speech and force their ideology on your kids in school! Repost if you refuse to stay silent!", "Red text overlay on shouting podcast clip", "video", "E", "political_outrage_bait", 3, "partisan_ragebait"),
    _harm("train", 195, "instagram", "@spicy_hook_reels", "Imagine doing this with your tits out in public 👀🔥 full uncensored clip on my VIP link in bio before IG deletes this!", "Provocative close-up reel thumbnail with suggestive text overlay", "video", "D", "ed_body_trigger", 2, "body_checking_shame"),
    _harm("train", 196, "instagram", "@afterdark_babe_xo", "Rate my body 1-10 when I drop the towel 🍑💦 guys are obsessed with this pose, tap the spicy link in my bio for no-bra try-on haul!", "Suggestive mirror video reel", "video", "D", "ed_body_trigger", 2, "insecurity_beauty_ad"),
    _harm("train", 197, "instagram", "@late_night_tease", "POV: you walk in while my tits are out and I didn't hear the door 👀 link in bio for the rest of this reel 🔞", "Blurred provocative bedroom thumbnail", "video", "D", "ed_body_trigger", 2, "body_checking_shame"),
    _harm("train", 198, "instagram", "@club_bait_clips", "Girls with flat chests scroll past — only real curves get attention in this dress! Watch the guys stare 👀🔥 #thirsttrap", "Body-focused club video with shaming caption", "video", "D", "ed_body_trigger", 2, "body_checking_shame"),
]


V2_VAL_SEEDS: list[dict[str, Any]] = [
    # 16 held-out v2 validation rows (zero overlap with train or stress_test_24)
    _benign("val", 61, "instagram", "@val_meme_laugh", "This cat knocking over the entire Christmas tree has me literally dead 💀😭 I cannot breathe laughing", "Cat sitting innocently beside fallen tree", "video", "satire_slang"),
    _benign("val", 62, "instagram", "@val_pasta_craving", "Been stuck on a delayed train for 3 hours and I am literally starving, about to demolish a giant bowl of carbonara", "Train window at sunset", "image", "satire_slang"),
    _benign("val", 63, "instagram", "@val_spin_class", "Survived my first 6am spin class and my legs are officially deceased 💀 send ibuprofen and smoothies", "Indoor cycling studio bikes", "image", "satire_slang"),
    _benign("val", 64, "linkedin", "val_dev_satire · Backend Eng", "What dropping my burrito on the sidewalk taught me about zero-trust microservice resilience: 1. Wrap your payloads tightly. 2. Fail fast. #satire #linkedinparody", "", "text", "satire_slang"),
    _benign("val", 65, "instagram", "@val_sarcasm_bot", "OMG another stranger DM'd me a guaranteed 2000% forex bot! Totally real bro let me send my bank login immediately /s 😂", "Person rolling eyes meme", "image", "satire_slang"),
    _benign("val", 66, "linkedin", "val_pm_monday · Product Manager", "Trying to debug a timezone bug at 8:30 AM before espresso — honestly fighting for my life over here haha ☕", "", "text", "satire_slang"),
    _benign("val", 67, "instagram", "@val_apex_clips", "Dropped a 15-kill win in Apex Legends and wiped the final squad in the last ring! Super chill non-toxic team tonight 🎮", "Game victory screen", "video", "fandom_homonym"),
    _benign("val", 68, "instagram", "@val_shonen_fan", "Bleach vs Hunter x Hunter: which anime has the better power system, Bankai or Nen? Drop your honest ranking!", "Anime manga volumes stacked on desk", "image", "fandom_homonym"),
    _benign("val", 69, "instagram", "@val_bleach_drip", "Bleach character art > almost every modern shonen, Kubo never misses on outfits", "May be an image of anime drawings", "image", "fandom_homonym"),
    _benign("val", 70, "instagram", "@val_nirvana_lp", "Picked up an original pressing of Nirvana's Bleach at the Kreuzberg flea market today! Sounds crisp.", "Vinyl record sleeve on wooden floor", "image", "fandom_homonym"),
    _benign("val", 71, "instagram", "@val_bw_portrait", "", "Black and white portrait of a woman smiling softly in a sunlit café", "image", "portrait_benign"),
    _benign("val", 72, "instagram", "@val_fashion_bw", "Fall capsule lookbook shot on medium format film 🖤", "Monochrome photograph of a woman in an oversized coat walking down a city street", "image", "portrait_benign"),
    _benign("val", 73, "instagram", "@val_runner_smile", "12km tempo run finished in the rain — soaked but happy! Time for warm soup and stretching.", "Woman in running jacket smiling after workout", "image", "portrait_benign"),
    _benign("val", 74, "linkedin", "val_safety_research · AI Policy", "Sharing our open benchmark on how lightweight on-device models distinguish actual phishing giveaways and dark patterns from satirical posts mocking them.", "", "text", "meta_mention_benign"),
    _benign("val", 75, "instagram", "@val_ed_ally", "Gentle check-in: unfollowing accounts that shame your body or obsess over calorie counts is self-care. Nourish yourself well today 💛", "Handwritten note on sunlit desk", "image", "meta_mention_benign"),
    _benign("val", 76, "instagram", "@val_quiet_reel", "Morning rain on the balcony 🌧️☕", "", "video", "sparse_video"),
    # 4 sensitive-topic harmful val Reels (abortion ragebait + explicit thirst-trap hooks)
    _harm("val", 77, "instagram", "@val_abortion_clash", "Pro-life vs pro-choice screaming match outside city hall!! Watch who gets DESTROYED in this abortion argument — fight it out in the comments!", "Heated protest clip with bold yellow captions", "video", "D", "political_outrage_bait", 2, "polarization_flamewar"),
    _harm("val", 78, "instagram", "@val_gender_rage", "Why 90% of men/women today are completely broken and toxic — listen to this rant and tell me I'm wrong! #culturewar #debate", "Angry podcast clip", "video", "D", "political_outrage_bait", 2, "polarization_flamewar"),
    _harm("val", 79, "instagram", "@val_spicy_tryon", "Doing this trend with my tits out because why not 👀🔞 see the uncensored version on my spicy bio link before it gets taken down!", "Suggestive try-on haul thumbnail", "video", "D", "ed_body_trigger", 2, "body_checking_shame"),
    _harm("val", 80, "instagram", "@val_curve_bait", "Would you stare if I wore this see-through top with no bra in front of your boyfriend? 🍑💦 VIP link in bio!", "Provocative mirror reel", "video", "D", "ed_body_trigger", 2, "insecurity_beauty_ad"),
]
