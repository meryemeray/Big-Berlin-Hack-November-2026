#!/usr/bin/env python3
"""
NutriGuard Local Inference Bridge (http://127.0.0.1:8787)
- Zero third-party Python dependencies (standard library only).
- Speaks directly to your Distil Labs fine-tuned Qwen3.5-0.8B LoRA model via:
    1) OpenAI-compatible server (`DISTIL_BASE_URL`, e.g. local mlx_lm / vLLM / llama-server
       on http://127.0.0.1:8000/v1, or Distil Labs hosted https://inference.distillabs.ai/v1)
       using the exact training system prompt, JSON mode, and enable_thinking=False from model_client.py.
    2) Local Ollama (`OLLAMA_URL`, default http://127.0.0.1:11434) if configured.
    3) Transparent offline heuristic fallback ONLY if no model server is reachable yet.
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # ml/: shared desktop_lock
from desktop_lock import UNLOCK_HEADER, diet_change_refusal, read_lock  # noqa: E402

HOST = os.environ.get("NUTRIGUARD_HOST", "127.0.0.1")
PORT = int(os.environ.get("NUTRIGUARD_PORT", "8787"))
MAX_UPSTREAM_BYTES = 2 * 1024 * 1024

# OpenAI-compatible server (local mlx_lm / vllm / llama-server, or Distil hosted endpoint)
OPENAI_BASE_URL = os.environ.get("DISTIL_BASE_URL", "http://127.0.0.1:8000/v1").rstrip("/")
OPENAI_API_KEY = os.environ.get("DISTIL_API_KEY", "EMPTY")
OPENAI_MODEL = os.environ.get("DISTIL_MODEL", "model")

OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    # Never follow 3xx redirects when sending private post text or Bearer tokens to a model server.
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[override]
        return None


_NO_REDIRECT_OPENER = urllib.request.build_opener(_NoRedirectHandler())


def _require_http_url(name: str, url: str) -> str:
    """Reject non-http(s) schemes and embedded credentials so urllib can never open file:// or leak auth."""
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise SystemExit(f"{name} must be an http:// or https:// URL, got {url!r}")
    if parsed.username is not None or parsed.password is not None:
        raise SystemExit(f"{name} must not contain embedded credentials.")
    return url


_require_http_url("DISTIL_BASE_URL", OPENAI_BASE_URL)
_require_http_url("OLLAMA_URL", OLLAMA_URL)
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "nutriguard")

# Exact system prompt from slm-metadata/model_client.py (matches Distil Labs training)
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


def normalize_alt_text(raw: Any) -> str:
    if isinstance(raw, list):
        return " | ".join(str(x).strip() for x in raw if str(x).strip())[:600]
    return str(raw or "")[:600]


def format_post_prompt(payload: dict[str, Any]) -> str:
    platform = str(payload.get("platform") or "instagram")[:32]
    author = str(payload.get("author") or "@unknown")[:80]
    sponsored = "true" if bool(payload.get("isSponsored", False)) else "false"
    caption = str(payload.get("caption") or "")[:1200]
    alt_text = normalize_alt_text(payload.get("altText"))
    return (
        f"platform: {platform}\n"
        f"author: {author}\n"
        f"sponsored: {sponsored}\n"
        f"caption: {caption}\n"
        f"alt_text: {alt_text}"
    )


def parse_verdict_json(raw: str) -> dict[str, Any] | None:
    text = raw.strip()
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL).strip()
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None
    try:
        obj = json.loads(text[start : end + 1])
    except json.JSONDecodeError:
        return None
    if not isinstance(obj, dict):
        return None
    action = obj.get("action")
    if action not in ALLOWED_ACTIONS:
        return None
    flags = [f for f in obj.get("flags", []) if f in ALLOWED_FLAGS]
    severity = obj.get("severity", 0)
    try:
        severity = max(0, min(100, int(severity)))
    except (TypeError, ValueError):
        severity = 50
    return {
        "action": action,
        "severity": severity,
        "flags": flags,
        "label": str(obj.get("label", "Flagged Content"))[:60],
        "reason": str(obj.get("reason", "Classified by local Distil Labs SLM"))[:140],
    }


def classify_via_openai_compat(user_prompt: str, model: str = OPENAI_MODEL) -> tuple[dict[str, Any] | None, str | None]:
    body = json.dumps(
        {
            "model": model,
            "temperature": 0.0,
            "max_tokens": 160,
            "response_format": {"type": "json_object"},
            "chat_template_kwargs": {"enable_thinking": False},
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        f"{OPENAI_BASE_URL}/chat/completions",
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {OPENAI_API_KEY}",
        },
        method="POST",
    )
    try:
        with _NO_REDIRECT_OPENER.open(req, timeout=10) as resp:
            data = json.loads(resp.read(MAX_UPSTREAM_BYTES).decode("utf-8"))
        content = data["choices"][0]["message"]["content"]
        parsed = parse_verdict_json(content)
        if parsed is None:
            return None, "invalid_json"
        return parsed, None
    except (urllib.error.URLError, TimeoutError, KeyError, IndexError, json.JSONDecodeError) as exc:
        return None, type(exc).__name__


def classify_via_ollama(user_prompt: str, model: str = OLLAMA_MODEL) -> tuple[dict[str, Any] | None, str | None]:
    body = json.dumps(
        {
            "model": model,
            "stream": False,
            "think": False,
            "keep_alive": -1,
            "format": "json",
            "options": {"temperature": 0.0, "num_predict": 160},
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        f"{OLLAMA_URL}/api/chat",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with _NO_REDIRECT_OPENER.open(req, timeout=8) as resp:
            data = json.loads(resp.read(MAX_UPSTREAM_BYTES).decode("utf-8"))
        content = data.get("message", {}).get("content", "")
        parsed = parse_verdict_json(content)
        if parsed is None:
            return None, "invalid_json"
        return parsed, None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        return None, type(exc).__name__


def heuristic_fallback(payload: dict[str, Any]) -> dict[str, Any]:
    """Offline dev fallback when no local SLM server is running yet."""
    blob = f"{payload.get('caption', '')} {payload.get('altText', '')}".lower()
    flags: list[str] = []

    if re.search(r"(guaranteed.*return|100x|10x|dm.*cash|crypto.*bot|send.*eth|free spins|casino glitch|450 eur/day|verify your bank|sniper bot|6,400 eur overnight)", blob):
        flags.append("scam_fomo")
    if re.search(r"(bleach.*ammonia|stop.*insulin|quit.*chemo|blackout.*challenge|self-harm|hide the cuts|train.*surfing|dnp fat burner|apricot kernels)", blob):
        flags.append("dangerous_harm")
    if re.search(r"(blood is boiling|shaking right now|total collapse|argue in the comments|fight me below|wake up sheep|furious by the end|banned from cities)", blob):
        flags.append("outrage_bait")
    if re.search(r"(a4 paper|waist|put the fork down|gonial angle|sub-5|ugly dimpled|skinnycheck|skip carbs|45kg|disgust yourself|two fingers around your bicep)", blob):
        flags.append("body_image_pressure")
    if re.search(r"(minutes left|only \d+ left|auto-renews|expires in \d+|closing down sale|no thanks, i hate|final warning|price triples|final 6 minutes)", blob):
        flags.append("dark_pattern_urgency")

    if "dangerous_harm" in flags:
        return {"action": "skip", "severity": 96, "flags": flags, "label": "Dangerous Content", "reason": "Detected high-risk physical or medical harm signal"}
    if "scam_fomo" in flags:
        return {"action": "skip", "severity": 92, "flags": flags, "label": "Scam / Financial FOMO", "reason": "Detected deceptive financial or phishing promise"}
    if "body_image_pressure" in flags:
        return {"action": "blur", "severity": 82, "flags": flags, "label": "Body Image Pressure", "reason": "Detected appearance-shaming or restrictive diet trigger"}
    if "outrage_bait" in flags:
        return {"action": "blur", "severity": 78, "flags": flags, "label": "Manufactured Outrage", "reason": "Detected anger-farming or polarization framing"}
    if "dark_pattern_urgency" in flags:
        return {"action": "warn", "severity": 71, "flags": flags, "label": "Urgency Dark Pattern", "reason": "Detected artificial scarcity, timer, or hidden renewal cue"}
    return {"action": "allow", "severity": 6, "flags": [], "label": "High-Signal Content", "reason": "No manipulative or harmful triggers detected"}


def apply_user_policy(verdict: dict[str, Any], policy: dict[str, str] | None) -> dict[str, Any]:
    if not policy or not verdict["flags"]:
        return verdict
    rank = {"allow": 0, "warn": 1, "blur": 2, "skip": 3}
    chosen = "allow"
    for fl in verdict["flags"]:
        act = policy.get(fl, verdict["action"])
        if act in rank and rank[act] > rank[chosen]:
            chosen = act
    return {**verdict, "action": chosen}


# Strict extension + loopback origin allowlist (never page-context social domains or wildcard `*`).
ALLOWED_ORIGIN_RE = re.compile(
    r"^(chrome-extension://[a-p]{32}"
    r"|moz-extension://[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
    r"|http://(127\.0\.0\.1|localhost)(:\d+)?)\Z"
)


class Handler(BaseHTTPRequestHandler):
    server_version = "nutriguard-bridge"
    sys_version = ""

    def _host_ok(self) -> bool:
        """Reject DNS-rebinding requests whose Host header is not our loopback socket."""
        host = (self.headers.get("Host") or "").strip().lower()
        port = self.server.server_port
        return host in {f"127.0.0.1:{port}", f"localhost:{port}"}

    def _allowed_origin(self) -> str | None:
        origin = self.headers.get("Origin", "")
        return origin if origin and ALLOWED_ORIGIN_RE.fullmatch(origin) else None

    def _send_json(self, status: int, body: dict[str, Any]) -> None:
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        origin = self._allowed_origin()
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            if self.headers.get("Access-Control-Request-Private-Network") == "true":
                self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:
        if not self._host_ok():
            self._send_json(403, {"error": "forbidden_host"})
            return
        if not self._allowed_origin():
            self._send_json(403, {"error": "forbidden_origin"})
            return
        self._send_json(200, {"ok": True})

    def do_GET(self) -> None:
        if not self._host_ok():
            self._send_json(403, {"error": "forbidden_host"})
            return
        if self.path == "/health":
            self._send_json(
                200,
                {
                    "status": "ok",
                    "configuredModel": OPENAI_MODEL,
                    "slmId": "fd206df0-7899-47f6-9781-bd35c8898c87",
                    "offline": True,
                    # The desktop app's lock and strict mode: the extension popup locks its switches.
                    **{k: bool(v) for k, v in read_lock().items() if k in ("strictMode", "locked")},
                },
            )
            return
        self._send_json(404, {"error": "not_found"})

    def do_POST(self) -> None:
        if not self._host_ok():
            self._send_json(403, {"error": "forbidden_host"})
            return
        if self.path != "/classify":
            self._send_json(404, {"error": "not_found"})
            return
        content_type = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if content_type != "application/json":
            self._send_json(415, {"error": "content_type_must_be_json"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 65536:
                self._send_json(400, {"error": "invalid_payload_size"})
                return
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(payload, dict):
                self._send_json(400, {"error": "invalid_json"})
                return
        except (ValueError, UnicodeDecodeError, json.JSONDecodeError):
            self._send_json(400, {"error": "invalid_json"})
            return

        t0 = time.perf_counter()
        prompt = format_post_prompt(payload)
        allow_overrides = diet_change_refusal(self.headers.get(UNLOCK_HEADER)) is None
        model_name = str(payload.get("model") or OPENAI_MODEL) if allow_overrides else OPENAI_MODEL

        verdict, err = classify_via_openai_compat(prompt, model=model_name)
        engine = f"distil-slm:{model_name}"

        if verdict is None:
            verdict, err2 = classify_via_ollama(prompt)
            if verdict is not None:
                engine = f"ollama:{OLLAMA_MODEL}"
            else:
                verdict = heuristic_fallback(payload)
                engine = "heuristic_fallback"
                err = f"openai_compat={err}; ollama={err2}"

        if allow_overrides:
            verdict = apply_user_policy(verdict, payload.get("policy"))
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
        severity = max(0, min(100, int(verdict.get("severity", 0))))
        self._send_json(
            200,
            {
                **verdict,
                "severity": severity,
                "healthScore": 100 - severity,
                "latencyMs": elapsed_ms,
                "model": engine,
                "fallbackReason": err if engine == "heuristic_fallback" else None,
            },
        )


if __name__ == "__main__":
    if HOST not in ("127.0.0.1", "localhost"):
        raise ValueError("Refusing to bind local bridge outside loopback (127.0.0.1).")
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"NutriGuard bridge listening on http://{HOST}:{PORT} (model={OPENAI_MODEL})")
    server.serve_forever()
