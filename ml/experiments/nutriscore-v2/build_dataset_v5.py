"""Build zero-leakage v5 Distil Labs upload package:
  v1 + v2 + v3 + v4 + v5 (real_feed_beauty_linkedin_seeds).

Verifies zero overlap against ALL FOUR frozen & held-out evaluation suites:
  1. Frozen 168-row evaluation suite (`golden_eval.py` + `adversarial_eval.py`)
  2. 30-case `reality_matrix_test.py`
  3. 28-case `messy_real_world_test.py`
  4. Optional held-out real Chrome browser audit JSON (Pass 1 / Pass 2 real posts)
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
from dataset_sources.satire_slang_seeds import V2_TRAIN_SEEDS, V2_VAL_SEEDS
from dataset_sources.train_seeds import TRAIN_SEEDS
from dataset_sources.val_seeds import VAL_SEEDS
from messy_real_world_test import MESSY_CASES
from reality_matrix_test import REALITY_CASES

V5_OUT_DIR = HERE / "data" / "distil_upload_v5"
AUDIT_OUT = HERE / "data" / "dataset_audit_v5.json"


IG_BOILERPLATE_RE = re.compile(
    r"(?:photo|video)\s+by\s+[^.]{1,60}\s+on\s+[a-z]+\s+\d{1,2},?\s+\d{4}\.?\s*"
    r"|may\s+be\s+an\s+image\s+of\s+(?:one\s+or\s+more\s+people|1\s+person)?",
    re.IGNORECASE,
)


def _five_grams(text: str) -> set[tuple[str, ...]]:
    cleaned = IG_BOILERPLATE_RE.sub(" ", text)
    toks = re.findall(r"[a-z0-9]+", cleaned.lower())
    return {tuple(toks[i : i + 5]) for i in range(max(0, len(toks) - 4))}


def main() -> int:
    train_v5 = (
        list(TRAIN_SEEDS)
        + list(V2_TRAIN_SEEDS)
        + list(V3_TRAIN_SEEDS)
        + list(V4_OCR_TRAIN_SEEDS)
        + list(V5_TRAIN_SEEDS)
    )
    val_v5 = (
        list(VAL_SEEDS)
        + list(V2_VAL_SEEDS)
        + list(V3_VAL_SEEDS)
        + list(V4_OCR_VAL_SEEDS)
        + list(V5_VAL_SEEDS)
    )

    # Assert unique IDs across all train & val seeds
    seen_ids: set[str] = set()
    dup_ids: list[str] = []
    for row in train_v5 + val_v5:
        rid = str(row.get("id", ""))
        if rid in seen_ids:
            dup_ids.append(rid)
        seen_ids.add(rid)

    audit = audit_splits(train_v5, val_v5, GOLDEN_EVAL, ADVERSARIAL_EVAL)

    # Zero-leakage check against Reality Matrix + Messy Real-World Stress Suite
    stress_posts = [c["post"] for c in REALITY_CASES] + [c["post"] for c in MESSY_CASES]
    # Also check against Pass 1 held-out Chrome browser posts if present via CLI arg
    if len(sys.argv) > 1:
        extra_path = Path(sys.argv[1])
        if extra_path.is_file():
            extra_rows = json.loads(extra_path.read_text(encoding="utf-8"))
            stress_posts.extend(extra_rows)

    stress_authors = {
        str(p.get("author", "")).strip().lower() for p in stress_posts if p.get("author")
    }
    stress_5grams: set[tuple[str, ...]] = set()
    for p in stress_posts:
        stress_5grams |= _five_grams(f"{p.get('text', '')} {p.get('altText', '')}")

    upload_rows = train_v5 + val_v5
    new_rows = (
        list(V3_TRAIN_SEEDS)
        + list(V3_VAL_SEEDS)
        + list(V4_OCR_TRAIN_SEEDS)
        + list(V4_OCR_VAL_SEEDS)
        + list(V5_TRAIN_SEEDS)
        + list(V5_VAL_SEEDS)
    )
    shared_stress_authors = sorted(
        {
            str(r["post"].get("author", "")).strip().lower()
            for r in upload_rows
            if str(r["post"].get("author", "")).strip().lower() in stress_authors
        }
    )
    stress_5gram_hits: list[str] = []
    for r in new_rows:
        g = _five_grams(f"{r['post'].get('text', '')} {r['post'].get('altText', '')}")
        overlap = g & stress_5grams
        if overlap:
            stress_5gram_hits.append(f"{r['id']}: {' '.join(next(iter(overlap)))}")

    audit["duplicateIds"] = dup_ids
    audit["stressSuiteSharedAuthors"] = shared_stress_authors
    audit["stressSuiteFiveGramHits"] = stress_5gram_hits
    if dup_ids or shared_stress_authors or stress_5gram_hits:
        audit["passed"] = False

    AUDIT_OUT.parent.mkdir(parents=True, exist_ok=True)
    AUDIT_OUT.write_text(json.dumps(audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    V5_OUT_DIR.mkdir(parents=True, exist_ok=True)
    write_jsonl(V5_OUT_DIR / "train.jsonl", [to_distil_record(r, "messages") for r in train_v5])
    write_jsonl(V5_OUT_DIR / "test.jsonl", [to_distil_record(r, "messages") for r in val_v5])
    shutil.copy2(HERE / "config_v5.yaml", V5_OUT_DIR / "config.yaml")
    shutil.copy2(HERE / "job_description_v5.json", V5_OUT_DIR / "job_description.json")

    benign_train = sum(1 for r in train_v5 if r["perception"]["flag"] == "benign")
    benign_val = sum(1 for r in val_v5 if r["perception"]["flag"] == "benign")
    spon_benign = sum(1 for r in train_v5 if r["post"].get("isSponsored") and r["perception"]["flag"] == "benign")
    spon_harm = sum(1 for r in train_v5 if r["post"].get("isSponsored") and r["perception"]["flag"] != "benign")
    meta_nonempty = sum(1 for r in train_v5 if str(r["post"].get("metadataSummary", "")).strip())
    print(
        f"Built v5 Distil package (train={len(train_v5)} [{benign_train} benign / {len(train_v5)-benign_train} harm], "
        f"val={len(val_v5)} [{benign_val} benign / {len(val_v5)-benign_val} harm]) | "
        f"sponsored={spon_benign}b/{spon_harm}h | meta_nonempty={meta_nonempty} | "
        f"passed={audit['passed']} | dupIds={len(dup_ids)} | schemaErrors={len(audit['schemaErrors'])} | "
        f"golden5gram={len(audit['goldenFiveGramCollisions'])} | stressAuthors={len(shared_stress_authors)} | "
        f"stress5grams={len(stress_5gram_hits)} | maxGoldenCosine={audit['maxGoldenUploadCosine']:.4f}"
    )
    if not audit["passed"]:
        print("AUDIT FAIL DETAILS:", json.dumps(audit, indent=2))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
