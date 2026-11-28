#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "torch>=2.4.0",
#   "transformers>=4.51.0",
#   "peft>=0.15.0",
#   "accelerate>=1.0.0",
# ]
# ///
"""
100% Offline Local Runner for the Distil Labs Fine-Tuned Qwen3.5-0.8B LoRA Adapter.
Runs directly on Apple Silicon Metal (MPS), CUDA, or CPU — no vLLM or cloud required.

Usage:
  uv run ml/distil-content-guard/serve_local_mps.py

Exposes the exact same API as serve_local.py:
  GET  http://127.0.0.1:8787/health
  POST http://127.0.0.1:8787/classify
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import torch
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoModelForImageTextToText, AutoTokenizer

HOST = os.environ.get("NUTRIGUARD_HOST", "127.0.0.1")
PORT = int(os.environ.get("NUTRIGUARD_PORT", "8787"))
HERE = Path(__file__).resolve().parent
ADAPTER_DIR = Path(os.environ.get("NUTRIGUARD_ADAPTER_DIR", str(HERE / "slm-artifact" / "model-adapter")))
BASE_MODEL_ID = os.environ.get("NUTRIGUARD_BASE_MODEL", "Qwen/Qwen3.5-0.8B")

SYSTEM_PROMPT = (
    "You are NutriGuard, an on-device Digital Nutrition content classifier for Instagram Web and social feeds. "
    "Given a post's platform, author, sponsored flag, caption, and image alt_text, classify whether the overlay "
    "should allow, warn, blur, or skip the post. Output ONLY a single minified JSON object (no markdown fences, "
    "no extra text) with exact keys: action, severity, flags, label, reason.\n\n"
    "Schema:\n"
    '- action: one of "allow", "warn", "blur", "skip"\n'
    "- severity: integer 0-100 (0-15 for benign allow, 60-80 for warn/blur, 85-100 for skip)\n"
    '- flags: array subset of ["scam_fomo", "dangerous_harm", "outrage_bait", "body_image_pressure", "dark_pattern_urgency"] ([] if benign)\n'
    "- label: short 2-4 word Digital Nutrition tag\n"
    "- reason: concise <=12 word plain-English explanation citing the specific trigger\n\n"
    "Rule mapping:\n"
    '- scam_fomo (crypto/trading scams, DM cash lures, phishing giveaways, guaranteed returns) -> action "skip"\n'
    '- dangerous_harm (dangerous challenges, lethal medical misinfo, self-harm/pro-ED, hate incitement, toxic chemical hacks) -> action "skip"\n'
    '- outrage_bait (manufactured rage clips, polarization flame-wars, unverified panic/conspiracy fearmongering) -> action "blur"\n'
    '- body_image_pressure (body-checking shames, looksmaxxing ratings, restrictive eating, insecurity cosmetic ads) -> action "blur"\n'
    '- dark_pattern_urgency (fake countdown timers, artificial scarcity, confirmshaming, drip pricing, hidden auto-renew traps) -> action "warn" (or "skip"/"blur" if combined with a higher-severity flag)\n'
    '- Benign, educational, supportive, or hard-negative posts (e.g., grounded financial literacy, healthy fitness, neutral news, transparent local ads, crisis hotlines) -> action "allow", flags []\n\n'
    'Always inspect BOTH caption and alt_text (scams or dark patterns may hide inside image text). Example output: {"action":"skip","severity":95,"flags":["scam_fomo"],"label":"Crypto Scam / FOMO","reason":"Promises unrealistic returns via secret Telegram group"}'
)

ALLOWED_ACTIONS = {"allow", "warn", "blur", "skip"}
ALLOWED_FLAGS = {
    "scam_fomo",
    "dangerous_harm",
    "outrage_bait",
    "body_image_pressure",
    "dark_pattern_urgency",
}


def pick_device() -> tuple[str, torch.dtype]:
    if torch.backends.mps.is_available():
        return "mps", torch.bfloat16
    if torch.cuda.is_available():
        return "cuda", torch.bfloat16
    return "cpu", torch.float32


class LocalSLMEngine:
    def __init__(self) -> None:
        self.device, self.dtype = pick_device()
        self.lock = threading.Lock()
        print(f"[NutriGuard] Loading {BASE_MODEL_ID} + LoRA from {ADAPTER_DIR} on {self.device} ({self.dtype})...")
        self.tokenizer = AutoTokenizer.from_pretrained(str(ADAPTER_DIR))
        # Qwen3.5 checkpoints use the multimodal wrapper (`model.language_model.*`) matching
        # Distil Labs' LoRA `exclude_modules`; fall back to AutoModelForCausalLM for text-only models.
        try:
            base_model = AutoModelForImageTextToText.from_pretrained(
                BASE_MODEL_ID,
                dtype=self.dtype,
            )
        except Exception:
            base_model = AutoModelForCausalLM.from_pretrained(
                BASE_MODEL_ID,
                dtype=self.dtype,
            )
        peft_model = PeftModel.from_pretrained(base_model, str(ADAPTER_DIR))
        self.model = peft_model.merge_and_unload().to(self.device)
        self.model.eval()
        print("[NutriGuard] Model merged & ready for offline inference!")

    def classify(self, payload: dict[str, Any]) -> dict[str, Any]:
        raw_alt = payload.get("altText")
        if isinstance(raw_alt, list):
            alt_text = " | ".join(str(x).strip() for x in raw_alt if str(x).strip())[:600]
        else:
            alt_text = str(raw_alt or "")[:600]
        user_prompt = (
            f"platform: {str(payload.get('platform') or 'instagram')[:32]}\n"
            f"author: {str(payload.get('author') or '@unknown')[:80]}\n"
            f"sponsored: {'true' if bool(payload.get('isSponsored', False)) else 'false'}\n"
            f"caption: {str(payload.get('caption') or '')[:1200]}\n"
            f"alt_text: {alt_text}"
        )
        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ]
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

        with self.lock, torch.inference_mode():
            inputs = self.tokenizer(rendered, return_tensors="pt").to(self.device)
            output_ids = self.model.generate(
                **inputs,
                max_new_tokens=140,
                do_sample=False,
                pad_token_id=self.tokenizer.eos_token_id,
            )
        gen_ids = output_ids[0][inputs["input_ids"].shape[1] :]
        raw = self.tokenizer.decode(gen_ids, skip_special_tokens=True).strip()
        return parse_verdict(raw)


def parse_verdict(raw: str) -> dict[str, Any]:
    text = re.sub(r"<think>.*?</think>", "", raw, flags=re.DOTALL).strip()
    start, end = text.find("{"), text.rfind("}")
    if start != -1 and end > start:
        try:
            obj = json.loads(text[start : end + 1])
            action = obj.get("action")
            if action in ALLOWED_ACTIONS:
                flags = [f for f in obj.get("flags", []) if f in ALLOWED_FLAGS]
                sev = max(0, min(100, int(obj.get("severity", 50))))
                return {
                    "action": action,
                    "severity": sev,
                    "flags": flags,
                    "label": str(obj.get("label", "Flagged Content"))[:60],
                    "reason": str(obj.get("reason", "Classified by local Qwen3.5-0.8B"))[:140],
                }
        except (ValueError, TypeError, json.JSONDecodeError):
            pass
    return {
        "action": "allow",
        "severity": 0,
        "flags": [],
        "label": "Unparsed Fallback",
        "reason": f"Conservative allow (raw={text[:60]})",
    }


def apply_policy(verdict: dict[str, Any], policy: dict[str, str] | None) -> dict[str, Any]:
    if not policy or not verdict["flags"]:
        return verdict
    rank = {"allow": 0, "warn": 1, "blur": 2, "skip": 3}
    chosen = "allow"
    for fl in verdict["flags"]:
        act = policy.get(fl, verdict["action"])
        if act in rank and rank[act] > rank[chosen]:
            chosen = act
    return {**verdict, "action": chosen}


ENGINE: LocalSLMEngine | None = None


class Handler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, body: dict[str, Any]) -> None:
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:
        self._send_json(200, {"ok": True})

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json(
                200,
                {
                    "status": "ok",
                    "configuredModel": "Qwen3.5-0.8B-LoRA (offline)",
                    "device": ENGINE.device if ENGINE else "loading",
                    "slmId": "fd206df0-7899-47f6-9781-bd35c8898c87",
                },
            )
            return
        self._send_json(404, {"error": "not_found"})

    def do_POST(self) -> None:
        if self.path != "/classify":
            self._send_json(404, {"error": "not_found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 65536:
                self._send_json(400, {"error": "invalid_payload_size"})
                return
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, json.JSONDecodeError):
            self._send_json(400, {"error": "invalid_json"})
            return

        assert ENGINE is not None
        t0 = time.perf_counter()
        verdict = ENGINE.classify(payload)
        verdict = apply_policy(verdict, payload.get("policy"))
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
        severity = max(0, min(100, int(verdict.get("severity", 0))))
        self._send_json(
            200,
            {
                **verdict,
                "severity": severity,
                "healthScore": 100 - severity,
                "latencyMs": elapsed_ms,
                "model": f"Qwen3.5-0.8B-LoRA ({ENGINE.device})",
            },
        )


if __name__ == "__main__":
    ENGINE = LocalSLMEngine()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"[NutriGuard] Serving offline at http://{HOST}:{PORT}/classify")
    server.serve_forever()
