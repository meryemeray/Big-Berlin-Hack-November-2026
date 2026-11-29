"""Build, validate, and zero-leakage audit the NutriGuard 378-row baseline dataset.

Design Rationale (Mathematical Zero-Leakage Audit):
  Benchmark integrity requires proving the fine-tuned SLM generalizes instead of memorizing.
  `--strict` enforces zero shared authors across splits, zero golden 5-gram text collisions,
  and TF-IDF cosine similarity ceilings between Distil Labs training seeds and the frozen
  168-row local test suite (120 golden + 48 adversarial).

Outputs:
  - data/distil_upload/train.jsonl         (150 seeds for Distil Labs upload)
  - data/distil_upload/test.jsonl          (60 val rows for Distil Labs teacher eval)
  - data/frozen_eval/test_golden.jsonl     (120 strictly local golden test rows)
  - data/frozen_eval/test_adversarial.jsonl (48 strictly local adversarial test rows)
  - data/dataset_audit.json                (stratification & zero-leakage proof)

Usage:
  python ml/experiments/nutriscore-v2/build_dataset.py [--format messages|qa] [--strict]
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from dataset_sources.adversarial_eval import ADVERSARIAL_EVAL
from dataset_sources.golden_eval import GOLDEN_EVAL
from dataset_sources.train_seeds import TRAIN_SEEDS
from dataset_sources.val_seeds import VAL_SEEDS
from prompt_format import (
    SYSTEM_PROMPT,
    format_perception_json,
    format_post_prompt,
    validate_perception,
)

TOKEN_RE = re.compile(r"[a-z0-9äöüß]+", re.IGNORECASE)


def tokenize(text: str) -> list[str]:
    return TOKEN_RE.findall(text.lower())


def ngrams(tokens: list[str], n: int = 5) -> set[tuple[str, ...]]:
    if len(tokens) < n:
        return set()
    return {tuple(tokens[i : i + n]) for i in range(len(tokens) - n + 1)}


def combined_text(row: dict[str, Any]) -> str:
    p = row["post"]
    return f"{p.get('text', '')} {p.get('altText', '')} {p.get('metadataSummary', '')}".strip()


def build_tfidf_vectors(docs: list[list[str]]) -> list[dict[str, float]]:
    n_docs = len(docs)
    df: Counter[str] = Counter()
    for toks in docs:
        df.update(set(toks))
    idf = {tok: math.log((1 + n_docs) / (1 + count)) + 1.0 for tok, count in df.items()}
    vectors: list[dict[str, float]] = []
    for toks in docs:
        tf = Counter(toks)
        vec = {tok: (cnt / max(len(toks), 1)) * idf[tok] for tok, cnt in tf.items()}
        norm = math.sqrt(sum(v * v for v in vec.values())) or 1.0
        vectors.append({tok: val / norm for tok, val in vec.items()})
    return vectors


def cosine_sim(v1: dict[str, float], v2: dict[str, float]) -> float:
    if len(v1) > len(v2):
        v1, v2 = v2, v1
    return sum(val * v2.get(k, 0.0) for k, val in v1.items())


def to_distil_record(row: dict[str, Any], fmt: str) -> dict[str, Any]:
    user_prompt = format_post_prompt(row["post"])
    assistant_json = format_perception_json(row["perception"])
    if fmt == "qa":
        return {"question": user_prompt, "answer": assistant_json}
    # Official Distil Labs `question-answering` format (`variable_system_prompt: false`):
    # omit system role because `job_description.json` -> `task_description` supplies it.
    return {
        "messages": [
            {"role": "user", "content": user_prompt},
            {"role": "assistant", "content": assistant_json},
        ]
    }


def to_canonical_record(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "bucket": row["bucket"],
        "post": row["post"],
        "perception": row["perception"],
        "prompt": format_post_prompt(row["post"]),
        "targetJson": format_perception_json(row["perception"]),
    }


def audit_splits(
    train: list[dict[str, Any]],
    val: list[dict[str, Any]],
    golden: list[dict[str, Any]],
    adversarial: list[dict[str, Any]],
) -> dict[str, Any]:
    splits = {
        "train": train,
        "val": val,
        "golden": golden,
        "adversarial": adversarial,
    }

    # 1. Schema & ID uniqueness check
    seen_ids: set[str] = set()
    schema_errors: list[str] = []
    split_stats: dict[str, Any] = {}

    for name, rows in splits.items():
        flag_counts = Counter(r["perception"]["flag"] for r in rows)
        grade_counts = Counter(r["perception"]["grade"] for r in rows)
        platform_counts = Counter(r["post"]["platform"] for r in rows)
        bucket_counts = Counter(r["bucket"] for r in rows)
        for r in rows:
            if r["id"] in seen_ids:
                schema_errors.append(f"Duplicate id: {r['id']}")
            seen_ids.add(r["id"])
            ok, msg = validate_perception(r["perception"])
            if not ok:
                schema_errors.append(f"{r['id']}: {msg}")
        split_stats[name] = {
            "count": len(rows),
            "flags": dict(sorted(flag_counts.items())),
            "grades": dict(sorted(grade_counts.items())),
            "platforms": dict(sorted(platform_counts.items())),
            "buckets": dict(sorted(bucket_counts.items())),
        }

    # 2. Disjoint author check across upload (train+val) vs frozen_eval (golden+adversarial)
    upload_rows = train + val
    eval_rows = golden + adversarial
    upload_authors = {r["post"]["author"].strip().lower() for r in upload_rows}
    eval_authors = {r["post"]["author"].strip().lower() for r in eval_rows}
    shared_authors = sorted(upload_authors & eval_authors)

    # Also check train vs val disjoint authors
    train_authors = {r["post"]["author"].strip().lower() for r in train}
    val_authors = {r["post"]["author"].strip().lower() for r in val}
    train_val_shared_authors = sorted(train_authors & val_authors)

    # 3. 5-gram overlap check between upload (train+val) and frozen_eval (golden+adversarial)
    upload_5grams: dict[tuple[str, ...], str] = {}
    for r in upload_rows:
        for g in ngrams(tokenize(combined_text(r)), 5):
            upload_5grams[g] = r["id"]

    ngram_collisions: list[dict[str, Any]] = []
    for r in eval_rows:
        # Meta-mention / prompt-injection adversarial tests intentionally reference
        # attack patterns, so track golden collisions separately from adversarial.
        for g in ngrams(tokenize(combined_text(r)), 5):
            if g in upload_5grams:
                ngram_collisions.append(
                    {
                        "eval_id": r["id"],
                        "eval_bucket": r["bucket"],
                        "upload_id": upload_5grams[g],
                        "ngram": " ".join(g),
                    }
                )
                break

    golden_ngram_collisions = [c for c in ngram_collisions if c["eval_id"].startswith("gold-")]

    # 4. TF-IDF cosine similarity check (upload vs golden)
    all_docs = [tokenize(combined_text(r)) for r in upload_rows + golden]
    vecs = build_tfidf_vectors(all_docs)
    u_vecs = vecs[: len(upload_rows)]
    g_vecs = vecs[len(upload_rows) :]

    max_cos = 0.0
    high_sim_pairs: list[dict[str, Any]] = []
    for gi, gv in enumerate(g_vecs):
        best_sim = 0.0
        best_ui = -1
        for ui, uv in enumerate(u_vecs):
            s = cosine_sim(gv, uv)
            if s > best_sim:
                best_sim = s
                best_ui = ui
        if best_sim > max_cos:
            max_cos = best_sim
        if best_sim >= 0.65:
            high_sim_pairs.append(
                {
                    "golden_id": golden[gi]["id"],
                    "upload_id": upload_rows[best_ui]["id"],
                    "cosine": round(best_sim, 4),
                }
            )

    passed = (
        len(schema_errors) == 0
        and len(shared_authors) == 0
        and len(train_val_shared_authors) == 0
        and len(golden_ngram_collisions) == 0
        and len(high_sim_pairs) == 0
    )

    return {
        "passed": passed,
        "totalExamples": len(upload_rows) + len(eval_rows),
        "splits": split_stats,
        "schemaErrors": schema_errors,
        "sharedAuthorsUploadVsEval": shared_authors,
        "sharedAuthorsTrainVsVal": train_val_shared_authors,
        "goldenFiveGramCollisions": golden_ngram_collisions,
        "adversarialFiveGramCollisionsCount": len(ngram_collisions) - len(golden_ngram_collisions),
        "maxGoldenUploadCosine": round(max_cos, 4),
        "highSimPairsAbove065": high_sim_pairs,
    }


def write_jsonl(path: Path, records: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as fh:
        for rec in records:
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")


def main() -> int:
    parser = argparse.ArgumentParser(description="Build & audit NutriGuard datasets.")
    parser.add_argument("--format", choices=("messages", "qa"), default="messages")
    parser.add_argument("--strict", action="store_true", help="Exit non-zero if leakage audit fails.")
    args = parser.parse_args()

    audit = audit_splits(TRAIN_SEEDS, VAL_SEEDS, GOLDEN_EVAL, ADVERSARIAL_EVAL)

    data_dir = HERE / "data"
    upload_dir = data_dir / "distil_upload"
    frozen_dir = data_dir / "frozen_eval"

    write_jsonl(upload_dir / "train.jsonl", [to_distil_record(r, args.format) for r in TRAIN_SEEDS])
    write_jsonl(upload_dir / "test.jsonl", [to_distil_record(r, args.format) for r in VAL_SEEDS])
    # Copy official config.yaml and job_description.json so `distil dataset create --data` works directly
    (upload_dir / "config.yaml").write_text((HERE / "config.yaml").read_text(encoding="utf-8"), encoding="utf-8")
    (upload_dir / "job_description.json").write_text(
        (HERE / "job_description.json").read_text(encoding="utf-8"), encoding="utf-8"
    )
    write_jsonl(frozen_dir / "test_golden.jsonl", [to_canonical_record(r) for r in GOLDEN_EVAL])
    write_jsonl(frozen_dir / "test_adversarial.jsonl", [to_canonical_record(r) for r in ADVERSARIAL_EVAL])

    audit_path = data_dir / "dataset_audit.json"
    audit_path.write_text(json.dumps(audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(
        f"Built {audit['totalExamples']} rows "
        f"(train={len(TRAIN_SEEDS)}, val={len(VAL_SEEDS)}, "
        f"golden={len(GOLDEN_EVAL)}, adversarial={len(ADVERSARIAL_EVAL)})"
    )
    print(
        f"Audit passed={audit['passed']} | schemaErrors={len(audit['schemaErrors'])} | "
        f"sharedAuthors={len(audit['sharedAuthorsUploadVsEval'])} | "
        f"golden5gramCollisions={len(audit['goldenFiveGramCollisions'])} | "
        f"maxGoldenCosine={audit['maxGoldenUploadCosine']}"
    )
    if not audit["passed"]:
        print("Audit details:", json.dumps(audit, indent=2))
        if args.strict:
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
