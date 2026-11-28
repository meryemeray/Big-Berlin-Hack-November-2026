"""Build zero-leakage v4 Distil Labs upload package:
  v1 (train_seeds) + v2 (satire_slang_seeds) + v3 (messy_feed_seeds) + v4 (ocr_audio_ad_seeds).

Verifies zero overlap against all 3 frozen evaluation suites (226 cases total):
  1. Frozen 168-row evaluation suite (`golden_eval.py` + `adversarial_eval.py`)
  2. 30-case `reality_matrix_test.py`
  3. 28-case `messy_real_world_test.py`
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
from dataset_sources.ocr_audio_ad_seeds import V3_OCR_TRAIN_SEEDS, V3_OCR_VAL_SEEDS
from dataset_sources.satire_slang_seeds import V2_TRAIN_SEEDS, V2_VAL_SEEDS
from dataset_sources.train_seeds import TRAIN_SEEDS
from dataset_sources.val_seeds import VAL_SEEDS
from messy_real_world_test import MESSY_CASES
from reality_matrix_test import REALITY_CASES

V4_OUT_DIR = HERE / "data" / "distil_upload_v4"
AUDIT_OUT = HERE / "data" / "dataset_audit_v4.json"


def _five_grams(text: str) -> set[tuple[str, ...]]:
    toks = re.findall(r"[a-z0-9]+", text.lower())
    return {tuple(toks[i : i + 5]) for i in range(max(0, len(toks) - 4))}


def main() -> int:
    train_v4 = (
        list(TRAIN_SEEDS)
        + list(V2_TRAIN_SEEDS)
        + list(V3_TRAIN_SEEDS)
        + list(V3_OCR_TRAIN_SEEDS)
    )
    val_v4 = (
        list(VAL_SEEDS)
        + list(V2_VAL_SEEDS)
        + list(V3_VAL_SEEDS)
        + list(V3_OCR_VAL_SEEDS)
    )

    audit = audit_splits(train_v4, val_v4, GOLDEN_EVAL, ADVERSARIAL_EVAL)

    # Zero-leakage check against Reality Matrix + Messy Real-World Stress Suite
    stress_posts = [c["post"] for c in REALITY_CASES] + [c["post"] for c in MESSY_CASES]
    stress_authors = {
        str(p.get("author", "")).strip().lower() for p in stress_posts if p.get("author")
    }
    stress_5grams: set[tuple[str, ...]] = set()
    for p in stress_posts:
        stress_5grams |= _five_grams(f"{p.get('text', '')} {p.get('altText', '')}")

    upload_rows = train_v4 + val_v4
    new_rows = list(V3_TRAIN_SEEDS) + list(V3_VAL_SEEDS) + list(V3_OCR_TRAIN_SEEDS) + list(V3_OCR_VAL_SEEDS)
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

    audit["stressSuiteSharedAuthors"] = shared_stress_authors
    audit["stressSuiteFiveGramHits"] = stress_5gram_hits
    if shared_stress_authors or stress_5gram_hits:
        audit["passed"] = False

    AUDIT_OUT.parent.mkdir(parents=True, exist_ok=True)
    AUDIT_OUT.write_text(json.dumps(audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    V4_OUT_DIR.mkdir(parents=True, exist_ok=True)
    write_jsonl(V4_OUT_DIR / "train.jsonl", [to_distil_record(r, "messages") for r in train_v4])
    write_jsonl(V4_OUT_DIR / "test.jsonl", [to_distil_record(r, "messages") for r in val_v4])
    shutil.copy2(HERE / "config_v4.yaml", V4_OUT_DIR / "config.yaml")
    shutil.copy2(HERE / "job_description_v4.json", V4_OUT_DIR / "job_description.json")

    benign_train = sum(1 for r in train_v4 if r["perception"]["flag"] == "benign")
    print(
        f"Built v4 Distil package (train={len(train_v4)} [{benign_train} benign / {len(train_v4)-benign_train} harm], "
        f"val={len(val_v4)}) | passed={audit['passed']} | schemaErrors={len(audit['schemaErrors'])} | "
        f"golden5gram={len(audit['goldenFiveGramCollisions'])} | stressAuthors={len(shared_stress_authors)} | "
        f"stress5grams={len(stress_5gram_hits)} | maxGoldenCosine={audit['maxGoldenUploadCosine']:.4f}"
    )
    if not audit["passed"]:
        print("AUDIT FAIL DETAILS:", json.dumps(audit, indent=2))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
