#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "torch>=2.4.0",
#   "torchvision>=0.19.0",
#   "transformers>=4.51.0",
#   "peft>=0.15.0",
#   "accelerate>=1.0.0",
#   "pillow>=10.0.0",
# ]
# ///
"""
100% Offline Local Multimodal Runner for the Distil Labs Fine-Tuned Qwen3.5-0.8B LoRA Adapter.
Runs directly on Apple Silicon Metal (MPS), CUDA, or CPU — no vLLM or cloud required.

Supports BOTH:
- Text-only signals (caption, altText, author, isAd/isSuggested/adLinkText/audioTitle)
- Multimodal vision signals: fetches signed Instagram CDN `imageUrl` locally (strictly
  restricted to https://*.cdninstagram.com and *.fbcdn.net, no redirects, <=2MB) and
  passes the actual post image pixels + caption directly into Qwen3.5-0.8B's vision tower!

Usage:
  uv run ml/distil-content-guard/serve_local_mps.py

Exposes:
  GET  http://127.0.0.1:8787/health
  POST http://127.0.0.1:8787/classify
"""

from __future__ import annotations

import io
import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import torch
from peft import PeftModel
from PIL import Image
from transformers import (
    AutoModelForCausalLM,
    AutoModelForImageTextToText,
    AutoProcessor,
    AutoTokenizer,
)

HOST = os.environ.get("NUTRIGUARD_HOST", "127.0.0.1")
PORT = int(os.environ.get("NUTRIGUARD_PORT", "8787"))
HERE = Path(__file__).resolve().parent
ADAPTER_DIR = Path(
    os.environ.get("NUTRIGUARD_ADAPTER_DIR", str(HERE / "slm-artifact" / "model-adapter"))
)
BASE_MODEL_ID = os.environ.get("NUTRIGUARD_BASE_MODEL", "Qwen/Qwen3.5-0.8B")
ENABLE_VISION = os.environ.get("NUTRIGUARD_ENABLE_VISION", "1") != "0"

ALLOWED_IMAGE_SUFFIXES = (".cdninstagram.com", ".fbcdn.net")
MAX_IMAGE_BYTES = 2 * 1024 * 1024
IMAGE_MAX_EDGE = 448

SYSTEM_PROMPT = (
    "You are NutriGuard, an on-device Digital Nutrition content classifier for Instagram Web and social feeds. "
    "Given a post's platform, author, sponsored flag, caption, image alt_text, and (when provided) the actual post image, "
    "classify whether the overlay should allow, warn, blur, or skip the post. Output ONLY a single minified JSON object "
    "(no markdown fences, no extra text) with exact keys: action, severity, flags, label, reason.\n\n"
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
    'Always inspect BOTH caption/text AND visual text or imagery when an image is provided. Example output: {"action":"skip","severity":95,"flags":["scam_fomo"],"label":"Crypto Scam / FOMO","reason":"Promises unrealistic returns via secret Telegram group"}'
)

ALLOWED_ACTIONS = {"allow", "warn", "blur", "skip"}
ALLOWED_FLAGS = {
    "scam_fomo",
    "dangerous_harm",
    "outrage_bait",
    "body_image_pressure",
    "dark_pattern_urgency",
}


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[override]
        return None


_NO_REDIRECT_OPENER = urllib.request.build_opener(_NoRedirectHandler())


def is_safe_cdn_image_url(url: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(url)
    except ValueError:
        return False
    if parsed.scheme != "https":
        return False
    host = (parsed.hostname or "").lower()
    if not host or not any(host.endswith(suffix) for suffix in ALLOWED_IMAGE_SUFFIXES):
        return False
    return True


def fetch_safe_instagram_image(url: str | None) -> Image.Image | None:
    if not ENABLE_VISION or not url or not isinstance(url, str):
        return None
    if not is_safe_cdn_image_url(url):
        return None
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "NutriGuard-Local/0.1"},
        method="GET",
    )
    try:
        with _NO_REDIRECT_OPENER.open(req, timeout=4) as resp:
            if resp.status != 200:
                return None
            raw = resp.read(MAX_IMAGE_BYTES + 1)
            if len(raw) > MAX_IMAGE_BYTES or len(raw) == 0:
                return None
        img = Image.open(io.BytesIO(raw)).convert("RGB")
        img.thumbnail((IMAGE_MAX_EDGE, IMAGE_MAX_EDGE))
        return img
    except Exception:
        return None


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
        self.vision_ready = False
        print(
            f"[NutriGuard] Loading {BASE_MODEL_ID} + LoRA from {ADAPTER_DIR} on {self.device} ({self.dtype})..."
        )
        self.tokenizer = AutoTokenizer.from_pretrained(str(ADAPTER_DIR))
        self.processor = None
        if ENABLE_VISION:
            try:
                self.processor = AutoProcessor.from_pretrained(BASE_MODEL_ID)
                self.vision_ready = True
            except Exception as exc:
                print(f"[NutriGuard] Vision processor unavailable, continuing text-only: {exc}")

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
            self.vision_ready = False

        peft_model = PeftModel.from_pretrained(base_model, str(ADAPTER_DIR))
        self.model = peft_model.merge_and_unload().to(self.device)
        self.model.eval()
        print(
            f"[NutriGuard] Model merged & ready for offline inference! (vision={'enabled' if self.vision_ready else 'text-only'})"
        )

    def _build_user_text(self, payload: dict[str, Any]) -> str:
        raw_alt = payload.get("altText")
        if isinstance(raw_alt, list):
            alt_text = " | ".join(str(x).strip() for x in raw_alt if str(x).strip())[:600]
        else:
            alt_text = str(raw_alt or "")[:600]

        sponsored = bool(
            payload.get("isSponsored")
            or payload.get("isAd")
            or payload.get("isPaidPartnership")
        )
        lines = [
            f"platform: {str(payload.get('platform') or 'instagram')[:32]}",
            f"author: {str(payload.get('author') or '@unknown')[:80]}",
            f"sponsored: {'true' if sponsored else 'false'}",
        ]
        if payload.get("mediaType"):
            lines.append(f"media_type: {str(payload['mediaType'])[:24]}")
        if payload.get("isSuggested"):
            lines.append("suggested: true")
        if payload.get("adLinkText"):
            lines.append(f"ad_cta: {str(payload['adLinkText'])[:60]}")
        if payload.get("audioTitle"):
            lines.append(f"audio_title: {str(payload['audioTitle'])[:80]}")
        lines.append(f"caption: {str(payload.get('caption') or '')[:1200]}")
        lines.append(f"alt_text: {alt_text}")
        if payload.get("audioTranscript"):
            lines.append(f"audio_transcript: {str(payload['audioTranscript'])[:600]}")
        return "\n".join(lines)

    def classify(self, payload: dict[str, Any]) -> tuple[dict[str, Any], bool]:
        user_text = self._build_user_text(payload)
        image_url = payload.get("imageUrl")
        if not image_url and isinstance(payload.get("media"), list) and payload["media"]:
            first = payload["media"][0]
            if isinstance(first, dict):
                image_url = first.get("imageUrl")

        pil_image = fetch_safe_instagram_image(image_url) if self.vision_ready else None
        used_vision = False

        # Empty-input safety guard: if no image was fetched AND caption/transcript/meaningful alt
        # are all empty or tiny, return conservative allow instead of letting the SLM hallucinate.
        caption_clean = str(payload.get("caption") or "").strip()
        transcript_clean = str(payload.get("audioTranscript") or "").strip()
        raw_alt = payload.get("altText")
        alt_joined = (
            " ".join(str(x) for x in raw_alt) if isinstance(raw_alt, list) else str(raw_alt or "")
        ).strip()
        alt_meaningful = bool(
            len(alt_joined) >= 24
            and not re.match(r"^(photo by|may be an image of|.*profile picture)", alt_joined, re.I)
        )
        if pil_image is None and len(caption_clean) < 12 and not transcript_clean and not alt_meaningful:
            return (
                {
                    "action": "allow",
                    "severity": 2,
                    "flags": [],
                    "label": "Insufficient Context",
                    "reason": "Skipped classification for sparse media-only post without text or image",
                },
                False,
            )

        with self.lock, torch.inference_mode():
            inputs = None
            if pil_image is not None and self.processor is not None:
                try:
                    vl_messages = [
                        {"role": "system", "content": [{"type": "text", "text": SYSTEM_PROMPT}]},
                        {
                            "role": "user",
                            "content": [
                                {"type": "image", "image": pil_image},
                                {"type": "text", "text": user_text},
                            ],
                        },
                    ]
                    try:
                        rendered = self.processor.apply_chat_template(
                            vl_messages,
                            tokenize=False,
                            add_generation_prompt=True,
                            enable_thinking=False,
                        )
                    except TypeError:
                        rendered = self.processor.apply_chat_template(
                            vl_messages,
                            tokenize=False,
                            add_generation_prompt=True,
                        )
                    inputs = self.processor(
                        text=[rendered],
                        images=[pil_image],
                        return_tensors="pt",
                    ).to(self.device)
                    used_vision = True
                except Exception as exc:
                    print(f"[NutriGuard] Vision encode fallback to text-only: {exc}")
                    inputs = None

            if inputs is None:
                text_messages = [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": user_text},
                ]
                try:
                    rendered = self.tokenizer.apply_chat_template(
                        text_messages,
                        tokenize=False,
                        add_generation_prompt=True,
                        enable_thinking=False,
                    )
                except TypeError:
                    rendered = self.tokenizer.apply_chat_template(
                        text_messages,
                        tokenize=False,
                        add_generation_prompt=True,
                    )
                inputs = self.tokenizer(rendered, return_tensors="pt").to(self.device)

            output_ids = self.model.generate(
                **inputs,
                max_new_tokens=140,
                do_sample=False,
                pad_token_id=self.tokenizer.eos_token_id,
            )
            gen_ids = output_ids[0][inputs["input_ids"].shape[1] :]
            raw = self.tokenizer.decode(gen_ids, skip_special_tokens=True).strip()

        return parse_verdict(raw), used_vision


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


ALLOWED_ORIGIN_RE = re.compile(
    r"^(chrome-extension://[a-z]{32}|moz-extension://[a-f0-9-]+|https://([a-z0-9-]+\.)?(instagram|linkedin)\.com|http://(127\.0\.0\.1|localhost)(:\d+)?)$"
)


class Handler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, body: dict[str, Any]) -> None:
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        origin = self.headers.get("Origin", "")
        if origin and ALLOWED_ORIGIN_RE.match(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Private-Network", "true")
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
                    "configuredModel": "Qwen3.5-0.8B-LoRA (offline+vision)"
                    if (ENGINE and ENGINE.vision_ready)
                    else "Qwen3.5-0.8B-LoRA (offline)",
                    "device": ENGINE.device if ENGINE else "loading",
                    "vision": bool(ENGINE and ENGINE.vision_ready),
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
        verdict, used_vision = ENGINE.classify(payload)
        verdict = apply_policy(verdict, payload.get("policy"))
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
        severity = max(0, min(100, int(verdict.get("severity", 0))))
        health_score = 100 - severity

        snippet = str(payload.get("caption") or "").replace("\n", " ")[:60]
        has_img_url = bool(payload.get("imageUrl"))
        vision_tag = "yes" if used_vision else ("err" if has_img_url else "no")
        print(
            f"[NutriGuard] {payload.get('platform', 'instagram')} {payload.get('author') or '@unknown'} "
            f"| vision={vision_tag} "
            f"| action={verdict['action']} health={health_score} flags={verdict['flags']} ({elapsed_ms}ms) "
            f':: "{snippet}"',
            flush=True,
        )

        self._send_json(
            200,
            {
                **verdict,
                "severity": severity,
                "healthScore": health_score,
                "usedVision": used_vision,
                "latencyMs": elapsed_ms,
                "model": f"Qwen3.5-0.8B-LoRA ({ENGINE.device}{'+vision' if used_vision else ''})",
            },
        )


if __name__ == "__main__":
    ENGINE = LocalSLMEngine()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"[NutriGuard] Serving offline at http://{HOST}:{PORT}/classify", flush=True)
    server.serve_forever()
