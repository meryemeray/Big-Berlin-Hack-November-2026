"""Build zero-leakage v2 Distil Labs upload package (v1 seeds + satire/sarcasm/slang/sensitive-Reels seeds).

Keeps the 168-row frozen golden + adversarial eval untouched and runs the full `audit_splits`
zero-leakage audit (0 schema errors, 0 shared authors, 0 golden 5-gram collisions, max cosine < 0.65).
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from build_dataset import audit_splits, to_distil_record, write_jsonl
from dataset_sources.adversarial_eval import ADVERSARIAL_EVAL
from dataset_sources.golden_eval import GOLDEN_EVAL
from dataset_sources.satire_slang_seeds import V2_TRAIN_SEEDS, V2_VAL_SEEDS
from dataset_sources.train_seeds import TRAIN_SEEDS
from dataset_sources.val_seeds import VAL_SEEDS

V2_OUT_DIR = HERE / "data" / "distil_upload_v2"
AUDIT_OUT = HERE / "data" / "dataset_audit_v2.json"


def main() -> int:
    train_v2 = list(TRAIN_SEEDS) + list(V2_TRAIN_SEEDS)
    val_v2 = list(VAL_SEEDS) + list(V2_VAL_SEEDS)

    audit = audit_splits(train_v2, val_v2, GOLDEN_EVAL, ADVERSARIAL_EVAL)
    AUDIT_OUT.parent.mkdir(parents=True, exist_ok=True)
    AUDIT_OUT.write_text(json.dumps(audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    V2_OUT_DIR.mkdir(parents=True, exist_ok=True)
    write_jsonl(V2_OUT_DIR / "train.jsonl", [to_distil_record(r, "messages") for r in train_v2])
    write_jsonl(V2_OUT_DIR / "test.jsonl", [to_distil_record(r, "messages") for r in val_v2])
    shutil.copy2(HERE / "config_v2.yaml", V2_OUT_DIR / "config.yaml")
    shutil.copy2(HERE / "job_description_v2.json", V2_OUT_DIR / "job_description.json")

    print(
        f"Built v2 Distil package (train={len(train_v2)}, val={len(val_v2)}) | "
        f"passed={audit['passed']} | schemaErrors={len(audit['schemaErrors'])} | "
        f"sharedAuthors={len(audit['sharedAuthorsUploadVsEval']) + len(audit['sharedAuthorsTrainVsVal'])} | "
        f"golden5gramCollisions={len(audit['goldenFiveGramCollisions'])} | "
        f"adv5gramCollisions={audit['adversarialFiveGramCollisionsCount']} | "
        f"maxGoldenCosine={audit['maxGoldenUploadCosine']:.4f}"
    )
    if not audit["passed"]:
        print("AUDIT FAIL DETAILS:", json.dumps(audit, indent=2))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
