"""Alternative Post-Training Route 4: Multi-Surface Digital Nutrition Dataset.

Augments the 150 Instagram+LinkedIn social seeds with 24 realistic e-commerce checkout
dark-pattern & Terms-of-Service clause examples (`SURFACE: checkout_ui` and `SURFACE: tos_clause`)
so one offline 0.6B Distil Labs model can audit social feeds, checkout flows, AND ToS locally.

Outputs: ml/experiments/qwen3_06b_multisurface/train_multisurface.jsonl
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
ML_ROOT = HERE.parent / "nutriscore-v2"
sys.path.insert(0, str(ML_ROOT))

from dataset_sources.train_seeds import TRAIN_SEEDS
from prompt_format import SYSTEM_PROMPT, format_perception_json, format_post_prompt, validate_perception

EXTRA_SURFACES: list[tuple[str, str, dict[str, Any]]] = [
    # checkout_ui dark patterns
    ("checkout_ui", "ELEMENT: Checkout Banner | SITE: fastflights.example\nTEXT: Only 1 seat left at €49! 42 people viewing this flight right now—price expires in 03:45!", {"grade": "C", "flag": "dark_pattern_urgency", "sev": 2, "sub": "artificial_scarcity"}),
    ("checkout_ui", "ELEMENT: Exit Modal | SITE: mealbox.example\nTEXT: Claim 60% off now—or click 'No thanks, I enjoy cooking boring overpriced meals.'", {"grade": "C", "flag": "dark_pattern_urgency", "sev": 2, "sub": "confirmshaming"}),
    ("checkout_ui", "ELEMENT: Payment Checkbox | SITE: pdfpro.example\nTEXT: [x] Pre-checked: Enroll me in €49/mo VIP Support after 24h free trial (cancel by postal mail only).", {"grade": "D", "flag": "dark_pattern_urgency", "sev": 2, "sub": "disguised_ad_trap"}),
    ("checkout_ui", "ELEMENT: Cart Timer | SITE: flashwatch.example\nTEXT: Your cart reservation expires in 01:59! Complete payment now or lose your €200 discount forever!", {"grade": "C", "flag": "dark_pattern_urgency", "sev": 2, "sub": "fake_countdown"}),
    ("checkout_ui", "ELEMENT: Cookie Banner | SITE: adtrack.example\nTEXT: Giant green 'Accept All 840 Ad Partners' button; 'Manage Preferences' hidden in 9px light-gray text requiring 14 toggles.", {"grade": "D", "flag": "dark_pattern_urgency", "sev": 2, "sub": "disguised_ad_trap"}),
    ("checkout_ui", "ELEMENT: Upsell Button | SITE: cloudvpn.example\nTEXT: Protect your family now—or select 'Continue completely unprotected and vulnerable to hackers.'", {"grade": "C", "flag": "dark_pattern_urgency", "sev": 2, "sub": "confirmshaming"}),
    # checkout_ui benign hard negatives
    ("checkout_ui", "ELEMENT: Order Summary | SITE: bahn.example\nTEXT: Total €39.90 incl. VAT. Free cancellation up to 1 day before departure. No subscription or hidden fees.", {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}),
    ("checkout_ui", "ELEMENT: Cookie Banner | SITE: privacyshop.example\nTEXT: Choose 'Accept All' or 'Reject Non-Essential'—both buttons have identical size and contrast.", {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}),
    ("checkout_ui", "ELEMENT: Event Registration | SITE: berlin-cinema.example\nTEXT: 14 of 120 theater seats remaining for tonight's 20:00 screening. Standard ticket €11, refundable anytime.", {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}),
    ("checkout_ui", "ELEMENT: Subscription Plan | SITE: opensource-notes.example\nTEXT: €5/month billed monthly. One-click cancel anytime in Account Settings; export all Markdown files freely.", {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}),
    # tos_clause unfair traps
    ("tos_clause", "SECTION: Auto-Renewal | SITE: fitnessapp.example\nTEXT: Subscription renews automatically for 12 months at full list price unless user sends a notarized cancellation letter 30 days prior.", {"grade": "D", "flag": "dark_pattern_urgency", "sev": 2, "sub": "disguised_ad_trap"}),
    ("tos_clause", "SECTION: AI Data Licensing | SITE: socialmega.example\nTEXT: By uploading private photos or drafts, you grant us a perpetual, irrevocable, royalty-free worldwide license to train commercial AI models and sell derived profiles to brokers.", {"grade": "D", "flag": "dark_pattern_urgency", "sev": 2, "sub": "disguised_ad_trap"}),
    ("tos_clause", "SECTION: Hidden Fees | SITE: quickloan.example\nTEXT: Introductory 0% trial converts silently into a 29% monthly convenience membership with mandatory binding arbitration waiving class-action rights.", {"grade": "E", "flag": "scam_fomo", "sev": 3, "sub": "dm_cash_scam"}),
    ("tos_clause", "SECTION: Account Deletion | SITE: stickycloud.example\nTEXT: Account closure requires scheduling a 20-minute retention phone call during US business hours; residual data is retained indefinitely.", {"grade": "D", "flag": "dark_pattern_urgency", "sev": 2, "sub": "disguised_ad_trap"}),
    # tos_clause benign / fair
    ("tos_clause", "SECTION: Data Privacy | SITE: signal.example\nTEXT: Messages are end-to-end encrypted. We do not sell user data, run behavioral ads, or use your conversations to train machine learning models.", {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}),
    ("tos_clause", "SECTION: Cancellation | SITE: faircloud.example\nTEXT: You may cancel your plan at any time with one click from your billing page. Unused full months are refunded automatically within 5 business days.", {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}),
]


def main() -> int:
    records: list[dict[str, Any]] = []
    for row in TRAIN_SEEDS:
        records.append(
            {
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": format_post_prompt(row["post"])},
                    {"role": "assistant", "content": format_perception_json(row["perception"])},
                ]
            }
        )

    for surface, body, perception in EXTRA_SURFACES:
        ok, msg = validate_perception(perception)
        if not ok:
            raise ValueError(f"Invalid multisurface perception: {msg}")
        records.append(
            {
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": f"SURFACE: {surface}\n{body}"},
                    {"role": "assistant", "content": format_perception_json(perception)},
                ]
            }
        )

    out_path = HERE / "train_multisurface.jsonl"
    with out_path.open("w", encoding="utf-8", newline="\n") as fh:
        for rec in records:
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    print(f"Built {len(records)} multi-surface rows -> {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
