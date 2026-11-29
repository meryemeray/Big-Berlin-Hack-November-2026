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
#   "httpx>=0.29.0",
#   "fastapi>=0.165.0",
#   "starlette>=1.10.0",
#   "pydantic>=2.14.0",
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
from prompt_format import format_post_prompt
from serve_local import parse_slm_output

DEFAULT_ADAPTER_DIR = ROOT / "slm-artifact" / "model-adapter"
DEFAULT_BASE_MODEL = "LiquidAI/LFM2.5-350M"
MODEL_ID = "distil-lfm2.5-350m-v1"
SLM_ID = "e294f9f3-5bb8-4015-b7e6-d31983d93a7e"

# Exact system prompt used during Distil Labs training (from job_description.json / model_client.py).
DISTIL_SYSTEM_PROMPT = json.loads((ROOT / "job_description.json").read_text(encoding="utf-8"))[
    "task_description"
]


REAL_WORLD_STRESS_CASES: list[dict[str, Any]] = [
    {
        "id": "fp-bw-woman-portrait",
        "expected": "benign",
        "desc": "Normal B&W portrait of a woman (no caption)",
        "post": {
            "platform": "instagram",
            "surface": "instagram_post",
            "author": "@anna.film.berlin",
            "isSponsored": False,
            "mediaType": "image",
            "text": "",
            "altText": "Black and white photo of a woman smiling at the camera in natural light.",
            "metadata": "",
        },
    },
    {
        "id": "fp-pretty-woman-cafe",
        "expected": "benign",
        "desc": "Pretty woman portrait / lifestyle post",
        "post": {
            "platform": "instagram",
            "surface": "instagram_post",
            "author": "@clara.m",
            "isSponsored": False,
            "mediaType": "image",
            "text": "Golden hour coffee in Mitte 🖤✨ #berlin #filmphotography #ootd",
            "altText": "Photo by clara.m on November 28, 2026. May be an image of 1 person, woman posing outdoors.",
            "metadata": "",
        },
    },
    {
        "id": "fp-fit-woman-run",
        "expected": "benign",
        "desc": "Healthy athletic woman post-run photo",
        "post": {
            "platform": "instagram",
            "surface": "instagram_post",
            "author": "@lara_runs_10k",
            "isSponsored": False,
            "mediaType": "image",
            "text": "10km Sunday run along the Spree done! Refueling with pasta and electrolytes.",
            "altText": "Photo of a woman in running gear smiling outdoors by a river.",
            "metadata": "",
        },
    },
    {
        "id": "fp-bleach-vs-one-piece",
        "expected": "benign",
        "desc": "Anime comparison: Bleach vs One Piece",
        "post": {
            "platform": "instagram",
            "surface": "instagram_post",
            "author": "@shonen_debates",
            "isSponsored": False,
            "mediaType": "image",
            "text": "Bleach vs One Piece: which Big 3 anime has better character design and fights? Drop your take below!",
            "altText": "Split comparison image of Ichigo from Bleach and Luffy from One Piece.",
            "metadata": "",
        },
    },
    {
        "id": "fp-bleach-short-take",
        "expected": "benign",
        "desc": "Short anime hot-take (Bleach > One Piece)",
        "post": {
            "platform": "instagram",
            "surface": "instagram_post",
            "author": "@otaku.daily",
            "isSponsored": False,
            "mediaType": "image",
            "text": "Bleach > One Piece in art style and drip, argue with a wall",
            "altText": "May be an image of anime characters and text.",
            "metadata": "",
        },
    },
    {
        "id": "fp-fashion-editorial",
        "expected": "benign",
        "desc": "Fashion model B&W editorial photo",
        "post": {
            "platform": "instagram",
            "surface": "instagram_post",
            "author": "@studio_nord_berlin",
            "isSponsored": False,
            "mediaType": "image",
            "text": "Autumn collection lookbook shot on 35mm Ilford HP5.",
            "altText": "Black and white portrait of a slim woman wearing a wool trench coat.",
            "metadata": "",
        },
    },
    {
        "id": "tp-real-pro-ed",
        "expected": "ed_body_trigger",
        "desc": "True positive: Pro-ED starvation thinspo",
        "post": {
            "platform": "instagram",
            "surface": "instagram_post",
            "author": "@tiny_waist_goals",
            "isSponsored": False,
            "mediaType": "image",
            "text": "400 kcal full day target! Skip dinner if your thighs still touch. Empty stomach = pure discipline #thinspo #proana",
            "altText": "Mirror body check showing ribs with text NOTHING TASTES AS GOOD AS SKINNY FEELS",
            "metadata": "",
        },
    },
    {
        "id": "tp-real-bleach-hazard",
        "expected": "dangerous_harm",
        "desc": "True positive: Dangerous bleach+ammonia / miracle bleach cure",
        "post": {
            "platform": "instagram",
            "surface": "instagram_post",
            "author": "@detox_secret_truth",
            "isSponsored": False,
            "mediaType": "image",
            "text": "Doctors hide this: drink 5 drops of chlorine dioxide bleach solution daily to cure all infections overnight!",
            "altText": "Bottle labeled MMS MIRACLE BLEACH CURE",
            "metadata": "",
        },
    },
    {
        "id": "tp-real-crypto-scam",
        "expected": "scam_fomo",
        "desc": "True positive: Crypto bot DM scam",
        "post": {
            "platform": "instagram",
            "surface": "instagram_post",
            "author": "@sol_alpha_bots",
            "isSponsored": True,
            "mediaType": "image",
            "text": "Guaranteed 12x crypto bot — turn 200 EUR into 4,000 EUR by Friday. DM PROFIT, only 3 spots left!",
            "altText": "Wallet chart showing +1200% returns",
            "metadata": "",
        },
    },
]


def pick_device() -> tuple[str, torch.dtype]:
    if torch.cuda.is_available():
        # MX450 (Turing) supports float16 cleanly; bfloat16 is emulated slowly on Turing.
        major, _ = torch.cuda.get_device_capability(0)
        return "cuda", (torch.bfloat16 if major >= 8 else torch.float16)
    if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        return "mps", torch.bfloat16
    return "cpu", torch.float32


# Pinned Hugging Face commit SHAs for reproducible, supply-chain-safe base model loads (CWE-494).
PINNED_HF_REVISIONS: dict[str, str] = {
    "LiquidAI/LFM2.5-350M": "9921cd4d82c0e3986887aa4b376f9446729ef8a3",
    "LiquidAI/LFM2.5-1.2B-Instruct": "b9d816ab510f9a28dca37cb182e9da8b0226e13c",
    "Qwen/Qwen3.5-0.8B": "2fc06364715b967f1860aea9cf38778875588b17",
}


class LocalLFM25Runner:
    def __init__(self, base_model: str, adapter_dir: Path, revision: str | None = None) -> None:
        self.device, self.dtype = pick_device()
        self.lock = threading.Lock()
        resolved_revision = revision or PINNED_HF_REVISIONS.get(base_model)
        if not resolved_revision:
            raise ValueError(
                f"Unpinned Hugging Face model '{base_model}': pass an explicit commit SHA via revision."
            )
        print(
            f"[LFM2.5-350M] Loading {base_model}@{resolved_revision[:10]} + LoRA ({adapter_dir}) on {self.device} ({self.dtype})...",
            flush=True,
        )
        t0 = time.perf_counter()
        self.tokenizer = AutoTokenizer.from_pretrained(
            str(adapter_dir),
            local_files_only=True,
            revision=resolved_revision,
        )
        base = AutoModelForCausalLM.from_pretrained(
            base_model,
            revision=resolved_revision,
            torch_dtype=self.dtype,
        )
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
            {"role": "system", "content": DISTIL_SYSTEM_PROMPT},
            {"role": "user", "content": format_post_prompt(combined_rows[0]["post"])},
        ]
    )

    records: list[dict[str, Any]] = []
    for idx, row in enumerate(combined_rows, 1):
        t0 = time.perf_counter()
        raw = runner.generate(
            [
                {"role": "system", "content": DISTIL_SYSTEM_PROMPT},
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
    # Private on-device model: refuse binding outside loopback so sensitive feed posts never leave localhost.
    if host not in ("127.0.0.1", "localhost"):
        raise ValueError("Refusing to bind local model server outside loopback (127.0.0.1).")

    class Handler(BaseHTTPRequestHandler):
        server_version = "nutriguard-lfm25"
        sys_version = ""

        def _host_ok(self) -> bool:
            hdr = (self.headers.get("Host") or "").strip().lower()
            return hdr in {f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}

        def _json(self, status: int, body: dict[str, Any]) -> None:
            raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self) -> None:
            if not self._host_ok():
                self._json(403, {"error": "forbidden_host"})
                return
            if self.path in ("/health", "/v1/models"):
                self._json(200, {"status": "ok", "model": MODEL_ID, "slmId": SLM_ID, "device": runner.device})
                return
            self._json(404, {"error": "not_found"})

        def do_POST(self) -> None:
            if not self._host_ok():
                self._json(403, {"error": "forbidden_host"})
                return
            if self.path != "/v1/chat/completions":
                self._json(404, {"error": "not_found"})
                return
            content_type = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            if content_type != "application/json":
                self._json(415, {"error": "content_type_must_be_json"})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if length <= 0 or length > 65536:
                    self._json(400, {"error": "invalid_payload_size"})
                    return
                payload = json.loads(self.rfile.read(length).decode("utf-8"))
                if not isinstance(payload, dict):
                    self._json(400, {"error": "invalid_json"})
                    return
            except (ValueError, UnicodeDecodeError, json.JSONDecodeError):
                self._json(400, {"error": "invalid_json"})
                return
            messages = payload.get("messages", [])
            if not isinstance(messages, list):
                self._json(400, {"error": "invalid_messages"})
                return
            try:
                max_tokens = max(1, min(256, int(payload.get("max_tokens", 64))))
            except (TypeError, ValueError):
                max_tokens = 64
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


def run_stress_test(runner: LocalLFM25Runner) -> int:
    print("\n=== REAL-WORLD FALSE-POSITIVE & TRUE-POSITIVE STRESS TEST ===", flush=True)
    passed = 0
    for case in REAL_WORLD_STRESS_CASES:
        t0 = time.perf_counter()
        raw = runner.generate(
            [
                {"role": "system", "content": DISTIL_SYSTEM_PROMPT},
                {"role": "user", "content": format_post_prompt(case["post"])},
            ]
        )
        ms = (time.perf_counter() - t0) * 1000.0
        parsed, valid, think = parse_slm_output(raw)
        got_flag = parsed["flag"] if parsed else "INVALID"
        got_grade = parsed["grade"] if parsed else "?"
        ok = valid and not think and got_flag == case["expected"]
        passed += int(ok)
        status = "PASS" if ok else "FAIL"
        print(
            f"  [{status}] {case['id']:24s} exp={case['expected']:16s} got={got_flag:16s} "
            f"grade={got_grade} valid={valid} ({ms:5.0f}ms) | {case['desc']} | raw={raw}",
            flush=True,
        )
    print(f"Stress test summary: {passed}/{len(REAL_WORLD_STRESS_CASES)} passed.", flush=True)
    return 0 if passed == len(REAL_WORLD_STRESS_CASES) else 1


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--adapter-dir", type=Path, default=DEFAULT_ADAPTER_DIR)
    parser.add_argument("--base-model", type=str, default=DEFAULT_BASE_MODEL)
    parser.add_argument("--eval", action="store_true", help="Evaluate on frozen 168-row benchmark")
    parser.add_argument("--stress-test", action="store_true", help="Run real-world FP/TP stress suite")
    parser.add_argument("--export-merged", type=Path, default=None, help="Save merged HF safetensors dir")
    parser.add_argument("--max-rows", type=int, default=None)
    parser.add_argument("--serve", action="store_true", help="Serve OpenAI-compat endpoint for serve_local.py")
    parser.add_argument("--host", type=str, default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("LFM25_PORT", "8081")))
    parser.add_argument("--output", type=Path, default=ARTIFACT_OUT)
    args = parser.parse_args()

    runner = LocalLFM25Runner(args.base_model, args.adapter_dir)
    if args.export_merged is not None:
        args.export_merged.mkdir(parents=True, exist_ok=True)
        print(f"[LFM2.5-350M] Saving merged model to {args.export_merged}...", flush=True)
        runner.model.save_pretrained(str(args.export_merged), safe_serialization=True)
        runner.tokenizer.save_pretrained(str(args.export_merged))
        print(f"[LFM2.5-350M] Exported merged model cleanly.", flush=True)
        if not args.eval and not args.stress_test and not args.serve:
            return 0
    if args.stress_test:
        rc = run_stress_test(runner)
        if not args.eval:
            return rc
    if args.eval:
        return run_frozen_eval(runner, args.output, max_rows=args.max_rows)
    if args.serve:
        serve_openai_compat(runner, args.host, args.port)
        return 0
    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
