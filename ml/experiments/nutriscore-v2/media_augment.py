"""Offline Media Augmentation Engine — Compare 4 Modes Side-by-Side:
  0. `text_only`   — Caption + DOM altText only (zero media decoding)
  1. `ocr_whisper` — RapidOCR (ONNX) on images + faster-whisper (tiny) on Reel audio -> Text SLM
  2. `local_vlm`   — Local Ollama Moondream VLM describes the image -> Text SLM
  3. `hybrid`      — Fast RapidOCR + Whisper primary; Moondream VLM fallback ONLY when text & OCR are sparse

Security Guardrail (Aikido SSRF-safe):
  Remote media fetches strictly require https:// and allowlisted social CDN host suffixes.
"""

from __future__ import annotations

import base64
import os
import tempfile
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

ALLOWED_CDN_SUFFIXES = (
    ".cdninstagram.com",
    ".fbcdn.net",
    ".licdn.com",
)

_OCR_ENGINE: Any = None
_WHISPER_MODEL: Any = None


def is_allowed_media_url(url: str) -> bool:
    try:
        parsed = urlparse(url.strip())
    except Exception:
        return False
    if parsed.scheme != "https" or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    return any(host.endswith(suffix) for suffix in ALLOWED_CDN_SUFFIXES)


def fetch_cdn_bytes(url: str, max_bytes: int = 8_000_000) -> bytes:
    if not is_allowed_media_url(url):
        raise ValueError(f"Blocked non-CDN media URL: {url}")
    with httpx.Client(timeout=10.0, follow_redirects=False) as client:
        resp = client.get(url)
        resp.raise_for_status()
        if len(resp.content) > max_bytes:
            raise ValueError("Media payload exceeds safe local size cap.")
        return resp.content


def _get_ocr() -> Any:
    global _OCR_ENGINE
    if _OCR_ENGINE is None:
        from rapidocr_onnxruntime import RapidOCR

        _OCR_ENGINE = RapidOCR()
    return _OCR_ENGINE


def _get_whisper() -> Any:
    global _WHISPER_MODEL
    if _WHISPER_MODEL is None:
        from faster_whisper import WhisperModel

        device = os.environ.get("NUTRIGUARD_WHISPER_DEVICE", "cpu")
        compute = "int8"
        _WHISPER_MODEL = WhisperModel("tiny", device=device, compute_type=compute)
    return _WHISPER_MODEL


def run_rapid_ocr(image_bytes: bytes) -> tuple[str, float]:
    """Run local ONNX RapidOCR on raw image bytes. Returns (extracted_text, elapsed_ms)."""
    t0 = time.perf_counter()
    ocr = _get_ocr()
    result, _ = ocr(image_bytes)
    lines: list[str] = []
    if result:
        for item in result:
            if len(item) >= 2 and isinstance(item[1], str) and item[1].strip():
                lines.append(item[1].strip())
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return " ".join(lines), round(elapsed_ms, 2)


def run_whisper_asr(audio_bytes: bytes, suffix: str = ".wav") -> tuple[str, float]:
    """Run local faster-whisper tiny on raw audio bytes. Returns (transcript, elapsed_ms)."""
    t0 = time.perf_counter()
    model = _get_whisper()
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(audio_bytes)
        tmp_path = Path(tmp.name)
    try:
        segments, _ = model.transcribe(str(tmp_path), beam_size=1, vad_filter=False)
        text = " ".join(seg.text.strip() for seg in segments if seg.text and seg.text.strip())
    finally:
        tmp_path.unlink(missing_ok=True)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return text, round(elapsed_ms, 2)


def run_local_vlm(
    image_bytes: bytes,
    *,
    model: str = "moondream",
    timeout_s: float = 45.0,
) -> tuple[str, float]:
    """Run tiny local Ollama VLM (Moondream) on raw image bytes for visual scene & text cues."""
    t0 = time.perf_counter()
    base_url = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
    b64 = base64.b64encode(image_bytes).decode("ascii")
    prompt = (
        "In 1-2 short factual sentences, transcribe any visible text on this social media image "
        "and note any countdown timers, crypto profit graphics, body-checking/extreme-thinness cues, "
        "or dangerous/shocking imagery. If it is normal or supportive, say so plainly."
    )
    body = {
        "model": model,
        "prompt": prompt,
        "images": [b64],
        "stream": False,
        "keep_alive": -1,
        "options": {"temperature": 0.0, "num_predict": 72},
    }
    with httpx.Client(timeout=timeout_s) as client:
        resp = client.post(f"{base_url}/api/generate", json=body)
        resp.raise_for_status()
        desc = str(resp.json().get("response", "")).strip()
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return desc, round(elapsed_ms, 2)


def augment_post_with_media(
    post: dict[str, Any],
    *,
    mode: str = "hybrid",
    image_bytes: bytes | None = None,
    audio_bytes: bytes | None = None,
    vlm_model: str = "moondream",
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Augment a PostSignal dict under `text_only`, `ocr_whisper`, `local_vlm`, or `hybrid`."""
    enriched = dict(post)
    trace: dict[str, Any] = {
        "mode": mode,
        "ocrMs": 0.0,
        "whisperMs": 0.0,
        "vlmMs": 0.0,
        "ocrText": "",
        "transcript": "",
        "vlmDescription": "",
    }
    if mode == "text_only":
        return enriched, trace

    parts: list[str] = []
    existing_alt = str(enriched.get("altText", "") or "").strip()
    if existing_alt:
        parts.append(existing_alt)

    caption_len = len(str(enriched.get("text", "") or "").strip())

    if image_bytes and mode in ("ocr_whisper", "hybrid"):
        ocr_text, ocr_ms = run_rapid_ocr(image_bytes)
        trace["ocrMs"] = ocr_ms
        trace["ocrText"] = ocr_text
        if ocr_text:
            parts.append(f"[OCR]: {ocr_text}")

    if audio_bytes and mode in ("ocr_whisper", "hybrid"):
        transcript, asr_ms = run_whisper_asr(audio_bytes)
        trace["whisperMs"] = asr_ms
        trace["transcript"] = transcript
        if transcript:
            parts.append(f"[AUDIO]: {transcript}")

    should_run_vlm = image_bytes is not None and (
        mode == "local_vlm"
        or (mode == "hybrid" and caption_len < 25 and len(trace["ocrText"]) < 15)
    )
    if should_run_vlm and image_bytes is not None:
        vlm_desc, vlm_ms = run_local_vlm(image_bytes, model=vlm_model)
        trace["vlmMs"] = vlm_ms
        trace["vlmDescription"] = vlm_desc
        if vlm_desc:
            parts.append(f"[VISUAL]: {vlm_desc}")

    enriched["altText"] = " | ".join(parts)
    return enriched, trace
