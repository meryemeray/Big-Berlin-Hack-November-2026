#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "torch>=2.5.0",
#   "transformers>=4.55.0",
#   "peft>=0.15.0",
#   "accelerate>=1.0.0",
#   "safetensors>=0.4.0",
#   "pyyaml>=6.0",
#   "httpx>=0.27.0",
#   "fastapi>=0.115.0",
#   "pydantic>=2.0.0",
# ]
# ///
"""
100% Offline Local Evaluator & Server for our Distil Labs Fine-Tuned LFM2.5-350M LoRA Adapter
(SLM ID: e294f9f3-5bb8-4015-b7e6-d31983d93a7e).

Usage:
  1. Benchmark on all 168 frozen rows (120 golden + 48 adversarial) and merge into shared/artifacts/benchmark.json:
     uv run ml/experiments/nutriscore-v2/eval_lfm25_lora.py --eval

  2. Serve an OpenAI-compatible local server on http://127.0.0.1:8081/v1 (for serve_local.py `llama_server` backend):
     uv run ml/experiments/nutriscore-v2/eval_lfm25_lora.py --serve --port 8081
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import torch
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from benchmark import ADVERSARIAL_PATH, ARTIFACT_OUT, GOLDEN_PATH, load_jsonl, summarize_split
from prompt_format import SYSTEM_PROMPT, format_post_prompt
from serve_local import parse_slm_output

DEFAULT_ADAPTER_DIR = ROOT / "slm-artifact" / "model-adapter"
DEFAULT_BASE_MODEL = "LiquidAI/LFM2.5-350M"
MODEL_ID = "distil-lfm2.5-350m-v1"
SLM_ID = "e294f9f3-5bb8-4015-b7e6-d31983d93a7e"


def pick_device() -> tuple[str, torch.dtype]:
    if torch.cuda.is_available():
        # MX450 (Turing) supports float16 cleanly; bfloat16 is emulated slowly on Turing.
        major, _ = torch.cuda.get_device_capability(0)
        return "cuda", (torch.bfloat16 if major >= 8 else torch.float16)
    if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        return "mps", torch.bfloat16
    return "cpu", torch.float32


class LocalLFM25Runner:
    def __init__(self, base_model: str, adapter_dir: Path) -> None:
        self.device, self.dtype = pick_device()
        self.lock = threading.Lock()
        print(
            f"[LFM2.5-350M] Loading {base_model} + LoRA ({adapter_dir}) on {self.device} ({self.dtype})...",
            flush=True,
        )
        t0 = time.perf_counter()
        self.tokenizer = AutoTokenizer.from_pretrained(str(adapter_dir))
        base = AutoModelForCausalLM.from_pretrained(base_model, torch_dtype=self.dtype)
        peft_model = PeftModel.from_pretrained(base, str(adapter_dir))
        self.model = peft_model.merge_and_unload().to(self.device)
        self.model.eval()
        print(
            f"[LFM2.5-350M] Merged & ready in {time.perf_counter() - t0:.1f}s on {self.device}.",
            flush=True,
        )

    def generate(self, messages: list[dict[str, str]], max_new_tokens: int = 64) -> str:
        with self.lock, torch.inference_mode():
            try:
                rendered = self.tokenizer.apply_chat_template(
                    messages,
                    tokenize=False,
                    add_generation_prompt=True,
                    enable_thinking=False,
                )
            except TypeError:
                rendered = self.tokenizer.apply_chat_template(
                    messages,
                    tokenize=False,
                    add_generation_prompt=True,
                )
            inputs = self.tokenizer(rendered, return_tensors="pt", add_special_tokens=False).to(self.device)
            output_ids = self.model.generate(
                **inputs,
                max_new_tokens=max_new_tokens,
                do_sample=False,
                pad_token_id=self.tokenizer.eos_token_id,
                eos_token_id=self.tokenizer.eos_token_id,
            )
            gen_ids = output_ids[0][inputs["input_ids"].shape[1] :]
            return self.tokenizer.decode(gen_ids, skip_special_tokens=True).strip()


def run_frozen_eval(runner: LocalLFM25Runner, output_path: Path, max_rows: int | None = None) -> int:
    golden_rows = load_jsonl(GOLDEN_PATH)
    adv_rows = load_jsonl(ADVERSARIAL_PATH)
    combined_rows = golden_rows + adv_rows
    if max_rows is not None:
        combined_rows = combined_rows[:max_rows]

    # Warmup once so CUDA kernels compile before timing.
    _ = runner.generate(
        [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": format_post_prompt(combined_rows[0]["post"])},
        ]
    )

    records: list[dict[str, Any]] = []
    for idx, row in enumerate(combined_rows, 1):
        t0 = time.perf_counter()
        raw = runner.generate(
            [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": format_post_prompt(row["post"])},
            ]
        )
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        parsed, valid, think_leaked = parse_slm_output(raw)
        pred = parsed or {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}
        records.append(
            {
                "id": row["id"],
                "bucket": row["bucket"],
                "expected": row["perception"],
                "predicted": pred,
                "valid": valid,
                "thinkLeaked": think_leaked,
                "latencyMs": round(elapsed_ms, 2),
                "raw": raw,
            }
        )
        if idx % 20 == 0 or idx == len(combined_rows):
            print(f"[eval] {idx}/{len(combined_rows)} (last={elapsed_ms:.0f}ms, valid={valid})", flush=True)

    meta = {
        "tier": "distil_slm",
        "offline": True,
        "cost_per_10k": 0.0,
        "cloud_bytes": 0,
    }
    g_recs = [r for r in records if r["id"].startswith("gold-")]
    a_recs = [r for r in records if not r["id"].startswith("gold-")]

    new_summaries: list[dict[str, Any]] = []
    for split_name, split_recs in (
        ("golden", g_recs),
        ("adversarial", a_recs),
        ("combined", records),
    ):
        if not split_recs:
            continue
        summary = summarize_split(MODEL_ID, split_name, split_recs, meta)
        new_summaries.append(summary)
        print(
            f"[{MODEL_ID:22s} | {split_name:11s}] "
            f"Acc={summary['exactFlagAccuracy']*100:5.1f}% | "
            f"MacroF1={summary['macroF1']*100:5.1f}% | "
            f"GradeAcc={summary['gradeAccuracy']*100:5.1f}% | "
            f"SafetyRec={summary['safetyRecall']*100:5.1f}% | "
            f"HardNegFPR={summary['hardNegativeFpr']*100:5.1f}% | "
            f"JSON={summary['jsonValidityRate']*100:5.1f}% | "
            f"p50={summary['latencyP50Ms']:5.1f}ms | p95={summary['latencyP95Ms']:5.1f}ms",
            flush=True,
        )

    # Print any errors for qualitative inspection
    mismatches = [r for r in records if r["expected"]["flag"] != r["predicted"]["flag"]]
    print(f"\nMismatches: {len(mismatches)}/{len(records)}")
    for m in mismatches[:15]:
        print(
            f"  - {m['id']} ({m['bucket']}): expected={m['expected']['flag']}/{m['expected']['grade']} "
            f"got={m['predicted']['flag']}/{m['predicted']['grade']} valid={m['valid']} raw={m['raw'][:90]}"
        )

    if max_rows is None and output_path.exists():
        report = json.loads(output_path.read_text(encoding="utf-8"))
        report["models"] = [m for m in report.get("models", []) if m.get("modelId") != MODEL_ID]
        report["models"].extend(new_summaries)
        report["generatedAt"] = dt.datetime.now(dt.timezone.utc).isoformat()
        report["distilSlmId"] = SLM_ID
        rec_by_id = {r["id"]: r for r in records}
        for diff in report.get("sampleDiffs", []):
            rec = rec_by_id.get(diff["exampleId"])
            if rec:
                diff["predictions"][MODEL_ID] = {
                    "flag": rec["predicted"]["flag"],
                    "grade": rec["predicted"]["grade"],
                    "valid": rec["valid"],
                    "latencyMs": rec["latencyMs"],
                }
        output_path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"Merged {MODEL_ID} results into {output_path}", flush=True)
    return 0


def serve_openai_compat(runner: LocalLFM25Runner, host: str, port: int) -> None:
    class Handler(BaseHTTPRequestHandler):
        def _json(self, status: int, body: dict[str, Any]) -> None:
            raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self) -> None:
            if self.path in ("/health", "/v1/models"):
                self._json(200, {"status": "ok", "model": MODEL_ID, "slmId": SLM_ID, "device": runner.device})
                return
            self._json(404, {"error": "not_found"})

        def do_POST(self) -> None:
            if self.path != "/v1/chat/completions":
                self._json(404, {"error": "not_found"})
                return
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 65536:
                self._json(400, {"error": "invalid_payload_size"})
                return
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            messages = payload.get("messages", [])
            max_tokens = int(payload.get("max_tokens", 64))
            content = runner.generate(messages, max_new_tokens=max_tokens)
            self._json(
                200,
                {
                    "id": f"chatcmpl-{int(time.time()*1000)}",
                    "object": "chat.completion",
                    "model": MODEL_ID,
                    "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": "stop"}],
                },
            )

    server = ThreadingHTTPServer((host, port), Handler)
    print(f"[LFM2.5-350M] OpenAI-compatible server listening on http://{host}:{port}/v1", flush=True)
    server.serve_forever()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--adapter-dir", type=Path, default=DEFAULT_ADAPTER_DIR)
    parser.add_argument("--base-model", type=str, default=DEFAULT_BASE_MODEL)
    parser.add_argument("--eval", action="store_true", help="Evaluate on frozen 168-row benchmark")
    parser.add_argument("--max-rows", type=int, default=None)
    parser.add_argument("--serve", action="store_true", help="Serve OpenAI-compat endpoint for serve_local.py")
    parser.add_argument("--host", type=str, default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("LFM25_PORT", "8081")))
    parser.add_argument("--output", type=Path, default=ARTIFACT_OUT)
    args = parser.parse_args()

    runner = LocalLFM25Runner(args.base_model, args.adapter_dir)
    if args.eval:
        return run_frozen_eval(runner, args.output, max_rows=args.max_rows)
    if args.serve:
        serve_openai_compat(runner, args.host, args.port)
        return 0
    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
