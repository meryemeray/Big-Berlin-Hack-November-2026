#!/usr/bin/env python3
"""
Benchmarks your Distil Labs fine-tuned local model vs. the un-tuned base model
on the strictly held-out `test.jsonl` (24 Instagram Web examples).

Usage:
  python3 benchmark.py --base qwen3:0.6b --tuned nutriguard
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Any

from serve_local import classify_via_ollama


def eval_model(model_name: str, test_rows: list[dict[str, Any]]) -> dict[str, Any]:
    valid_json = 0
    exact_action = 0
    flag_hits = 0
    latencies: list[float] = []
    cases: list[dict[str, Any]] = []

    for idx, row in enumerate(test_rows):
        msgs = row["messages"]
        user_prompt = msgs[1]["content"]
        gold = json.loads(msgs[2]["content"])

        t0 = time.perf_counter()
        pred, err = classify_via_ollama(user_prompt, model=model_name)
        dt_ms = round((time.perf_counter() - t0) * 1000, 1)
        latencies.append(dt_ms)

        ok_json = pred is not None
        ok_action = bool(pred and pred["action"] == gold["action"])
        ok_flag = bool(
            pred
            and (
                (not gold["flags"] and not pred["flags"])
                or bool(set(gold["flags"]) & set(pred["flags"]))
            )
        )
        if ok_json:
            valid_json += 1
        if ok_action:
            exact_action += 1
        if ok_flag:
            flag_hits += 1

        cases.append(
            {
                "id": idx + 1,
                "goldAction": gold["action"],
                "goldFlags": gold["flags"],
                "predAction": pred["action"] if pred else None,
                "predFlags": pred["flags"] if pred else [],
                "okAction": ok_action,
                "okFlag": ok_flag,
                "latencyMs": dt_ms,
                "error": err,
            }
        )

    n = max(1, len(test_rows))
    return {
        "model": model_name,
        "totalExamples": len(test_rows),
        "jsonValidityPct": round(valid_json / n * 100, 1),
        "actionAccuracyPct": round(exact_action / n * 100, 1),
        "flagMatchPct": round(flag_hits / n * 100, 1),
        "avgLatencyMs": round(sum(latencies) / n, 1),
        "cases": cases,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="qwen3:0.6b", help="Base Ollama model name")
    parser.add_argument("--tuned", default="nutriguard", help="Distil Labs fine-tuned Ollama model name")
    args = parser.parse_args()

    here = Path(__file__).resolve().parent
    test_path = here / "test.jsonl"
    test_rows = [json.loads(line) for line in test_path.read_text(encoding="utf-8").splitlines() if line.strip()]

    print(f"Evaluating base model ({args.base}) on {len(test_rows)} held-out examples...")
    base_res = eval_model(args.base, test_rows)
    print(f"Evaluating Distil Labs tuned model ({args.tuned}) on {len(test_rows)} held-out examples...")
    tuned_res = eval_model(args.tuned, test_rows)

    summary = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "dataset": "nutriguard-instagram-heldout-v1",
        "base": base_res,
        "tuned": tuned_res,
    }
    out_path = here / "benchmark.json"
    out_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print("\n=== HELD-OUT BENCHMARK SUMMARY ===")
    for label, r in [("BASE ", base_res), ("TUNED", tuned_res)]:
        print(
            f"{label} ({r['model']}): "
            f"JSON={r['jsonValidityPct']}% | ActionAcc={r['actionAccuracyPct']}% | "
            f"FlagMatch={r['flagMatchPct']}% | AvgLatency={r['avgLatencyMs']}ms"
        )
    print(f"Saved report to {out_path}")


if __name__ == "__main__":
    main()
