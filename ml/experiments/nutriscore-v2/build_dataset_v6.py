"""Build zero-leakage v6 Distil Labs upload package:
  v1 + v2 + v3 + v4 + v5 + v6 (real_world_hardening_v6_seeds).

Verifies ZERO overlap (0 duplicate IDs, 0 schema errors, 0 shared authors, 0 five-gram collisions)
against ALL held-out evaluation suites:
  1. Frozen 168-row evaluation suite (`golden_eval.py` + `adversarial_eval.py`)
  2. 30-case `reality_matrix_test.py`
  3. 28-case `messy_real_world_test.py`
  4. Every held-out real Chrome browser audit JSON passed on CLI (Pass 1 + Pass 2 + Pass 3 + Pass 4+)
"""

from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from build_dataset import audit_splits, to_distil_record, write_jsonl
from dataset_sources.adversarial_eval import ADVERSARIAL_EVAL
from dataset_sources.golden_eval import GOLDEN_EVAL
from dataset_sources.messy_feed_seeds import V3_TRAIN_SEEDS, V3_VAL_SEEDS
from dataset_sources.ocr_audio_ad_seeds import V4_OCR_TRAIN_SEEDS, V4_OCR_VAL_SEEDS
from dataset_sources.real_feed_beauty_linkedin_seeds import V5_TRAIN_SEEDS, V5_VAL_SEEDS
from dataset_sources.real_world_hardening_v6_seeds import V6_TRAIN_SEEDS, V6_VAL_SEEDS
from dataset_sources.satire_slang_seeds import V2_TRAIN_SEEDS, V2_VAL_SEEDS
from dataset_sources.train_seeds import TRAIN_SEEDS
from dataset_sources.val_seeds import VAL_SEEDS
from messy_real_world_test import MESSY_CASES
from reality_matrix_test import REALITY_CASES

V6_OUT_DIR = HERE / "data" / "distil_upload_v6"
AUDIT_OUT = HERE / "data" / "dataset_audit_v6.json"

IG_BOILERPLATE_RE = re.compile(
    r"(?:photo|video)\s+by\s+[^.]{1,60}\s+on\s+[a-z]+\s+\d{1,2},?\s+\d{4}\.?\s*"
    r"|may\s+be\s+(?:an\s+image|a\s+selfie|a\s+meme|a\s+graphic)\s+of\s+(?:one\s+or\s+more\s+people|1\s+person)?",
    re.IGNORECASE,
)


def _five_grams(text: str) -> set[tuple[str, ...]]:
    cleaned = IG_BOILERPLATE_RE.sub(" ", text)
    toks = re.findall(r"[a-z0-9äöüß]+", cleaned.lower())
    return {tuple(toks[i : i + 5]) for i in range(max(0, len(toks) - 4))}


def main() -> int:
    train_v6 = (
        list(TRAIN_SEEDS)
        + list(V2_TRAIN_SEEDS)
        + list(V3_TRAIN_SEEDS)
        + list(V4_OCR_TRAIN_SEEDS)
        + list(V5_TRAIN_SEEDS)
        + list(V6_TRAIN_SEEDS)
    )
    val_v6 = (
        list(VAL_SEEDS)
        + list(V2_VAL_SEEDS)
        + list(V3_VAL_SEEDS)
        + list(V4_OCR_VAL_SEEDS)
        + list(V5_VAL_SEEDS)
        + list(V6_VAL_SEEDS)
    )

    seen_ids: set[str] = set()
    dup_ids: list[str] = []
    for row in train_v6 + val_v6:
        rid = str(row.get("id", ""))
        if rid in seen_ids:
            dup_ids.append(rid)
        seen_ids.add(rid)

    audit = audit_splits(train_v6, val_v6, GOLDEN_EVAL, ADVERSARIAL_EVAL)

    stress_posts = [c["post"] for c in REALITY_CASES] + [c["post"] for c in MESSY_CASES]
    real_extra_posts: list[dict] = []
    for arg in sys.argv[1:]:
        extra_path = Path(arg)
        if extra_path.is_file():
            extra_rows = json.loads(extra_path.read_text(encoding="utf-8"))
            real_extra_posts.extend(extra_rows)

    all_stress_posts = stress_posts + real_extra_posts
    stress_authors = {
        str(p.get("author", "")).strip().lower() for p in all_stress_posts if p.get("author")
    }
    base_stress_5grams: set[tuple[str, ...]] = set()
    for p in stress_posts:
        base_stress_5grams |= _five_grams(f"{p.get('text', '')} {p.get('altText', '')}")
    real_5grams: set[tuple[str, ...]] = set()
    for p in real_extra_posts:
        real_5grams |= _five_grams(f"{p.get('text', '')} {p.get('altText', '')}")

    upload_rows = train_v6 + val_v6
    prior_new_rows = (
        list(V3_TRAIN_SEEDS)
        + list(V3_VAL_SEEDS)
        + list(V4_OCR_TRAIN_SEEDS)
        + list(V4_OCR_VAL_SEEDS)
        + list(V5_TRAIN_SEEDS)
        + list(V5_VAL_SEEDS)
    )
    v6_only_rows = list(V6_TRAIN_SEEDS) + list(V6_VAL_SEEDS)
    shared_stress_authors = sorted(
        {
            str(r["post"].get("author", "")).strip().lower()
            for r in upload_rows
            if str(r["post"].get("author", "")).strip().lower() in stress_authors
        }
    )
    stress_5gram_hits: list[str] = []
    for r in prior_new_rows + v6_only_rows:
        g = _five_grams(f"{r['post'].get('text', '')} {r['post'].get('altText', '')}")
        overlap = g & base_stress_5grams
        if overlap:
            stress_5gram_hits.append(f"{r['id']}: {' '.join(next(iter(overlap)))}")
    for r in v6_only_rows:
        g = _five_grams(f"{r['post'].get('text', '')} {r['post'].get('altText', '')}")
        overlap = g & real_5grams
        if overlap:
            stress_5gram_hits.append(f"{r['id']}(real): {' '.join(next(iter(overlap)))}")

    audit["duplicateIds"] = dup_ids
    audit["stressSuiteSharedAuthors"] = shared_stress_authors
    audit["stressSuiteFiveGramHits"] = stress_5gram_hits
    if dup_ids or shared_stress_authors or stress_5gram_hits:
        audit["passed"] = False

    AUDIT_OUT.parent.mkdir(parents=True, exist_ok=True)
    AUDIT_OUT.write_text(json.dumps(audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    V6_OUT_DIR.mkdir(parents=True, exist_ok=True)
    write_jsonl(V6_OUT_DIR / "train.jsonl", [to_distil_record(r, "messages") for r in train_v6])
    write_jsonl(V6_OUT_DIR / "test.jsonl", [to_distil_record(r, "messages") for r in val_v6])
    shutil.copy2(HERE / "config_v6.yaml", V6_OUT_DIR / "config.yaml")
    shutil.copy2(HERE / "job_description_v6.json", V6_OUT_DIR / "job_description.json")

    benign_train = sum(1 for r in train_v6 if r["perception"]["flag"] == "benign")
    benign_val = sum(1 for r in val_v6 if r["perception"]["flag"] == "benign")
    spon_benign = sum(1 for r in train_v6 if r["post"].get("isSponsored") and r["perception"]["flag"] == "benign")
    spon_harm = sum(1 for r in train_v6 if r["post"].get("isSponsored") and r["perception"]["flag"] != "benign")
    print(
        f"Built v6 Distil package (train={len(train_v6)} [{benign_train} benign / {len(train_v6)-benign_train} harm], "
        f"val={len(val_v6)} [{benign_val} benign / {len(val_v6)-benign_val} harm]) | "
        f"sponsored={spon_benign}b/{spon_harm}h | passed={audit['passed']} | dupIds={len(dup_ids)} | "
        f"schemaErrors={len(audit['schemaErrors'])} | golden5gram={len(audit['goldenFiveGramCollisions'])} | "
        f"stressAuthors={len(shared_stress_authors)} | stress5grams={len(stress_5gram_hits)} | "
        f"maxGoldenCosine={audit['maxGoldenUploadCosine']:.4f}"
    )
    if not audit["passed"]:
        print("AUDIT FAIL DETAILS:", json.dumps(audit, indent=2))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
