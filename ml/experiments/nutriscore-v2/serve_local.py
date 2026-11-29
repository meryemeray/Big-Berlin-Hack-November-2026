"""Local Offline Inference Bridge for NutriGuard (127.0.0.1:8787).

Why the model runs 100% locally on loopback:
  Social feed captions, image alt-text, spoken Reel transcripts, and followed-account signals
  are deeply private personal data. Sending them to a cloud LLM exposes a user's browsing habits
  and mental-health triggers and fails completely offline. By running our distilled LFM2.5-350M
  SLM strictly on `127.0.0.1`, zero feed bytes ever leave the user's machine.

Security & Reliability Guardrails:
  - Binds strictly to 127.0.0.1 (never 0.0.0.0) and rejects non-loopback `Host` headers (DNS rebinding)
  - Strict CORS origin allowlist (never `*`) + JSON Content-Type CSRF barrier + conditional LNA header
  - Desktop 2FA lock (`ml/desktop_lock.py`) hides private filters/logs/presets while locked and
    requires a CORS-excluded HMAC `X-NutriGuard-Unlock` header for admin/policy mutations
  - Loopback-only Ollama / llama-server upstream checks with redirects disabled (zero off-device bounce)
  - Top-level `"think": false` and `"keep_alive": -1` for Ollama (prevents Qwen3 <think> bomb)
  - Perception-level LRU cache so user diet changes re-apply in <0.1ms with zero re-inference
"""

from __future__ import annotations

import hashlib
import importlib.util
import json
import math
import os
import re
import sys
import threading
import time
from collections import OrderedDict, deque
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Any

import httpx
import yaml
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parents[1]))  # ml/: desktop_lock is shared with the SLM bridges

from clickhouse_sink import ClickHouseAnalyticsManager
from desktop_lock import UNLOCK_HEADER, diet_change_refusal, private_read_refusal, read_lock
from diet_store import DietStore, DietValidationError
from heuristics import heuristic_dev_classifier, regex_baseline
from media_augment import (
    MAX_FRAME_BYTES,
    FrameImageError,
    append_ocr_text,
    augment_post_dict,
    clear_media_caches,
    decode_frame_image,
    frame_ocr_available,
    is_allowed_loopback_url,
    ocr_enabled_from_env,
    ocr_frame_bytes,
    stt_enabled_from_env,
)
from policy_engine import DIET_PRESETS, apply_policy, find_topic, resolve_diet
from prompt_format import (
    SYSTEM_PROMPT,
    format_post_prompt,
    load_strict_grammar_schema,
    load_verdict_schema,
    system_prompt_for_profile,
    validate_perception,
)

REGISTRY_PATH = HERE / "models" / "registry.yaml"
THINK_TAG_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
JSON_OBJ_RE = re.compile(r"\{[^{}]*\}")
GENERIC_ALT_RE = re.compile(
    r"^(?:photo by\b|may be an image of\b|no photo description available|.*profile picture|.*profilbild)",
    re.IGNORECASE,
)


def is_sparse_empty_post(post_dict: dict[str, Any]) -> bool:
    """True only when caption (alphanumeric), OCR, STT transcript, meaningful altText, and ad CTA are all absent."""
    text = str(post_dict.get("text", "") or "").strip()
    text_lower = text.lower()
    if "[audio]:" in text_lower or "spoken in the video:" in text_lower:
        return False
    if len(re.sub(r"[\W_]+", "", text)) >= 3:
        return False
    alt = str(post_dict.get("altText", "") or "").strip()
    if "[ocr]:" in alt.lower():
        return False
    if len(alt) >= 24 and not GENERIC_ALT_RE.match(alt):
        return False
    meta = str(post_dict.get("metadataSummary", "") or "").strip()
    if "cta=" in meta.lower():
        return False
    return True


class PostSignalModel(BaseModel):
    """Accepts both canonical `shared/contracts.ts` PostSignal AND `browser-extension` PostSignal."""

    model_config = ConfigDict(extra="ignore")
    postId: str | None = Field(default=None, max_length=256)
    platform: str = "other"
    kind: str | None = None
    url: str | None = None
    author: str | None = Field(default="unknown", max_length=200)
    text: str | None = Field(default=None, max_length=8000)
    caption: str | None = Field(default=None, max_length=8000)
    altText: str | list[str] | None = None
    metadataSummary: str | None = Field(default="", max_length=2000)
    mediaType: str | None = None
    isSponsored: bool | None = False
    isAd: bool | None = False
    isSuggested: bool | None = False
    # The user follows the author (Instagram) or is a 1st-degree connection (LinkedIn).
    isFollowing: bool | None = None
    adLinkText: str | None = Field(default=None, max_length=500)
    audioTitle: str | None = Field(default=None, max_length=500)
    extractedAt: str | None = None
    imageUrl: str | None = Field(default=None, max_length=4096)
    audioUrl: str | None = Field(default=None, max_length=4096)

    def to_canonical_dict(self) -> dict[str, Any]:
        merged_text = (self.text if self.text is not None else self.caption) or ""
        if isinstance(self.altText, list):
            merged_alt = " | ".join(s.strip() for s in self.altText if isinstance(s, str) and s.strip())
        else:
            merged_alt = (self.altText or "").strip()

        media = self.mediaType
        if not media:
            if self.kind == "reel":
                media = "video"
            elif merged_alt:
                media = "image"
            else:
                media = "text"

        meta_parts: list[str] = []
        base_meta = (self.metadataSummary or "").strip()
        if base_meta:
            meta_parts.append(base_meta)
        if self.isAd and "paid_ad" not in base_meta:
            meta_parts.append("paid_ad")
        if self.isSuggested and "suggested_post" not in base_meta:
            meta_parts.append("suggested_post")
        if self.adLinkText and self.adLinkText.strip():
            meta_parts.append(f"cta={self.adLinkText.strip()[:180]}")
        if self.audioTitle and self.audioTitle.strip():
            meta_parts.append(f"audio={self.audioTitle.strip()[:180]}")
        merged_meta = " | ".join(meta_parts)[:2000]

        norm_author = (self.author or "unknown").strip() or "unknown"
        post_dict: dict[str, Any] = {
            "postId": (self.postId or "").strip(),
            "platform": self.platform,
            "url": self.url,
            "author": norm_author,
            "text": merged_text,
            "altText": merged_alt[:4000],
            "metadataSummary": merged_meta,
            "mediaType": media,
            "isSponsored": bool(self.isSponsored or self.isAd),
            "isSuggested": bool(self.isSuggested),
            "isFollowing": self.isFollowing is True,
            "extractedAt": self.extractedAt,
        }
        if not post_dict["postId"]:
            post_dict["postId"] = f"auto-{compute_post_hash(post_dict)}"
        return post_dict


class ClassifyRequestModel(BaseModel):
    """Accepts either `{ post, diet, modelOverride }` OR a flat browser-extension PostSignal."""

    model_config = ConfigDict(extra="ignore")
    post: PostSignalModel | None = None
    diet: dict[str, Any] | None = None
    modelOverride: str | None = None
    # Flat PostSignal fields for direct browser-extension/src/core/types.ts compatibility
    postId: str | None = Field(default=None, max_length=256)
    platform: str | None = Field(default=None, max_length=64)
    kind: str | None = Field(default=None, max_length=64)
    url: str | None = Field(default=None, max_length=2048)
    author: str | None = Field(default=None, max_length=200)
    text: str | None = Field(default=None, max_length=8000)
    caption: str | None = Field(default=None, max_length=8000)
    altText: str | list[str] | None = None
    metadataSummary: str | None = Field(default=None, max_length=2000)
    mediaType: str | None = Field(default=None, max_length=64)
    isSponsored: bool | None = None
    isAd: bool | None = None
    isSuggested: bool | None = None
    isFollowing: bool | None = None
    adLinkText: str | None = Field(default=None, max_length=500)
    audioTitle: str | None = Field(default=None, max_length=500)
    imageUrl: str | None = Field(default=None, max_length=4096)
    audioUrl: str | None = Field(default=None, max_length=4096)

    def resolve_post(self) -> dict[str, Any]:
        if self.post is not None:
            return self.post.to_canonical_dict()
        if self.platform is None and self.text is None and self.caption is None and self.altText is None:
            raise HTTPException(status_code=422, detail="Request must include 'post' or flat PostSignal fields.")
        try:
            flat = PostSignalModel(
                postId=self.postId,
                platform=self.platform or "other",
                kind=self.kind,
                url=self.url,
                author=self.author,
                text=self.text,
                caption=self.caption,
                altText=self.altText,
                metadataSummary=self.metadataSummary,
                mediaType=self.mediaType,
                isSponsored=self.isSponsored,
                isAd=self.isAd,
                isSuggested=self.isSuggested,
                isFollowing=self.isFollowing,
                adLinkText=self.adLinkText,
                audioTitle=self.audioTitle,
                imageUrl=self.imageUrl,
                audioUrl=self.audioUrl,
            )
        except ValidationError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        return flat.to_canonical_dict()


class ModelSwitchModel(BaseModel):
    modelId: str = Field(min_length=1, max_length=128)


class TelemetryOptInModel(BaseModel):
    enabled: bool


PREFERRED_DISTIL_MODELS: tuple[str, ...] = (
    "distil-lfm2-350m-v7",
    "distil-lfm2-350m-v6",
    "distil-lfm2-350m-v5",
    "distil-lfm25-12b-v7",
    "distil-lfm2-350m-v8",
    "distil-lfm2-350m-v4",
    "distil-lfm2-350m-v3",
    "distil-lfm2-350m-v2",
    "distil-lfm2-350m-v1",
    "distil-lfm25-12b-v6",
    "distil-qwen35-08b-v2",
    "distil-lfm25-12b-v2",
)


def pick_best_installed_model(registry: dict[str, Any], usable: list[str]) -> str:
    """Choose the highest-priority installed Distil fine-tuned model when NUTRIGUARD_MODEL is unset."""
    usable_set = set(usable)
    for candidate in PREFERRED_DISTIL_MODELS:
        if candidate in usable_set:
            return candidate
    models = registry.get("models") or {}
    for model_id in usable:
        if (models.get(model_id) or {}).get("tier") == "distil_slm":
            return model_id
    return str(registry.get("default_model", "heuristic-dev"))


def load_registry() -> dict[str, Any]:
    return yaml.safe_load(REGISTRY_PATH.read_text(encoding="utf-8"))


def compute_post_hash(post_dict: dict[str, Any]) -> str:
    payload = "|".join(
        [
            str(post_dict.get("platform", "")),
            str(post_dict.get("mediaType", "")),
            str(post_dict.get("author", "")),
            str(post_dict.get("text", "")),
            str(post_dict.get("altText", "")),
            str(post_dict.get("metadataSummary", "")),
            "1" if post_dict.get("isSponsored") else "0",
        ]
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:24]


def parse_slm_output(raw_text: str) -> tuple[dict[str, Any] | None, bool, bool]:
    """Parse raw SLM output. Returns (perception_or_none, json_valid, think_leaked)."""
    think_leaked = "<think>" in raw_text.lower() or "</think>" in raw_text.lower()
    cleaned = THINK_TAG_RE.sub("", raw_text).strip()
    candidate: str | None = cleaned
    try:
        parsed = json.loads(candidate)
    except json.JSONDecodeError:
        match = JSON_OBJ_RE.search(cleaned)
        if not match:
            return None, False, think_leaked
        try:
            parsed = json.loads(match.group(0))
        except json.JSONDecodeError:
            return None, False, think_leaked

    ok, _ = validate_perception(parsed)
    if not ok:
        return None, False, think_leaked
    return parsed, True, think_leaked


def _require_loopback_upstream(env_name: str, default_url: str) -> str:
    """Guarantee private social posts can only be forwarded to a local loopback model daemon."""
    base_url = os.environ.get(env_name, default_url).strip().rstrip("/")
    if not is_allowed_loopback_url(base_url):
        raise ValueError(f"Refusing non-loopback {env_name}: private posts must stay on 127.0.0.1.")
    return base_url


def infer_via_ollama(
    post_dict: dict[str, Any],
    profile: dict[str, Any],
    *,
    use_schema_grammar: bool = True,
    timeout_s: float = 15.0,
) -> tuple[dict[str, Any], int, bool, bool, str]:
    """Call local Ollama `/api/chat` with top-level `think: false` and `keep_alive: -1`."""
    base_url = _require_loopback_upstream("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    body: dict[str, Any] = {
        "model": profile["ollama_model"],
        "stream": False,
        "think": bool(profile.get("think", False)),
        "keep_alive": -1,
        "messages": [
            {"role": "system", "content": system_prompt_for_profile(profile)},
            {"role": "user", "content": format_post_prompt(post_dict)},
        ],
        "options": {
            "temperature": float(profile.get("temperature", 0.0)),
            "num_ctx": 3072,
            "num_predict": int(profile.get("max_tokens", 64)),
        },
    }
    if use_schema_grammar:
        body["format"] = load_strict_grammar_schema()

    # Disable redirects and env proxies so misconfigured HTTP_PROXY never leaks private feed text.
    with httpx.Client(timeout=timeout_s, follow_redirects=False, trust_env=False) as client:
        resp = client.post(f"{base_url}/api/chat", json=body)
        resp.raise_for_status()
        data = resp.json()

    raw_text = str(data.get("message", {}).get("content", ""))
    parsed, valid, think_leaked = parse_slm_output(raw_text)

    # Extract calibrated confidence from logprobs if Ollama returned them
    confidence = 90 if valid else 50
    logprobs = data.get("logprobs")
    if isinstance(logprobs, list) and logprobs:
        vals = [float(item["logprob"]) for item in logprobs if isinstance(item, dict) and "logprob" in item]
        if vals:
            mean_lp = sum(vals) / len(vals)
            confidence = max(1, min(99, int(round(math.exp(mean_lp) * 100))))

    if parsed is None:
        parsed = {"grade": "B", "flag": "benign", "sev": 0, "sub": "none"}
    return parsed, confidence, valid, think_leaked, raw_text


def infer_via_llama_server(
    post_dict: dict[str, Any],
    profile: dict[str, Any],
    *,
    use_schema_grammar: bool = True,
    timeout_s: float = 15.0,
) -> tuple[dict[str, Any], int, bool, bool, str]:
    """Call local `llama-server` OpenAI-compatible endpoint."""
    base_url = _require_loopback_upstream("LLAMA_SERVER_URL", "http://127.0.0.1:8080")
    body: dict[str, Any] = {
        "model": profile.get("llama_model", "local"),
        "temperature": float(profile.get("temperature", 0.0)),
        "max_tokens": int(profile.get("max_tokens", 48)),
        "logprobs": True,
        "messages": [
            {"role": "system", "content": system_prompt_for_profile(profile)},
            {"role": "user", "content": format_post_prompt(post_dict)},
        ],
    }
    if use_schema_grammar:
        body["response_format"] = {
            "type": "json_schema",
            "json_schema": {
                "name": "SlmPerception",
                "strict": True,
                "schema": load_strict_grammar_schema(),
            },
        }

    with httpx.Client(timeout=timeout_s, follow_redirects=False, trust_env=False) as client:
        resp = client.post(f"{base_url}/v1/chat/completions", json=body)
        resp.raise_for_status()
        data = resp.json()

    choice = (data.get("choices") or [{}])[0]
    raw_text = str(choice.get("message", {}).get("content", ""))
    parsed, valid, think_leaked = parse_slm_output(raw_text)

    confidence = 91 if valid else 50
    lp_content = (choice.get("logprobs") or {}).get("content")
    if isinstance(lp_content, list) and lp_content:
        vals = [float(t["logprob"]) for t in lp_content if isinstance(t, dict) and "logprob" in t]
        if vals:
            confidence = max(1, min(99, int(round(math.exp(sum(vals) / len(vals)) * 100))))

    if parsed is None:
        parsed = {"grade": "B", "flag": "benign", "sev": 0, "sub": "none"}
    return parsed, confidence, valid, think_leaked, raw_text


INSTALLED_CACHE_TTL_S = 10.0


def ollama_installed_models(timeout_s: float = 0.35) -> set[str]:
    """Model names Ollama has pulled on this machine (empty when Ollama isn't running)."""
    try:
        base_url = _require_loopback_upstream("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
        with httpx.Client(timeout=timeout_s, follow_redirects=False, trust_env=False) as client:
            resp = client.get(f"{base_url}/api/tags")
            resp.raise_for_status()
            models = resp.json().get("models", [])
    except Exception:
        return set()
    names: set[str] = set()
    for entry in models if isinstance(models, list) else []:
        for key in ("name", "model"):
            value = entry.get(key) if isinstance(entry, dict) else None
            if isinstance(value, str):
                names.add(value)
    return names


def llama_server_reachable(timeout_s: float = 1.0) -> bool:
    try:
        base_url = _require_loopback_upstream("LLAMA_SERVER_URL", "http://127.0.0.1:8080")
        with httpx.Client(timeout=timeout_s, follow_redirects=False, trust_env=False) as client:
            return client.get(f"{base_url}/health").status_code == 200
    except Exception:
        return False


def usable_model_ids(registry: dict[str, Any]) -> list[str]:
    """Registry models that can actually run here: built-in rules always, Ollama models only
    once pulled, llama-server models only while llama-server is up."""
    ollama: set[str] | None = None
    llama: bool | None = None
    usable: list[str] = []
    for model_id, profile in registry["models"].items():
        backend = profile.get("backend")
        if backend in ("heuristic", "regex"):
            usable.append(model_id)
        elif backend == "ollama":
            if ollama is None:
                ollama = ollama_installed_models()
            name = str(profile.get("ollama_model", ""))
            if name in ollama or f"{name}:latest" in ollama:
                usable.append(model_id)
        elif backend == "llama_server":
            if llama is None:
                llama = llama_server_reachable()
            if llama:
                usable.append(model_id)
    return usable


class BridgeState:
    def __init__(self, max_cache: int = 2048) -> None:
        self._lock = threading.Lock()
        self._flush_in_flight = False
        self.registry = load_registry()
        self._usable: tuple[float, list[str]] | None = None
        env_model = os.environ.get("NUTRIGUARD_MODEL", "").strip()
        default_model = self.registry.get("default_model", "heuristic-dev")
        self.active_model = env_model if env_model in self.registry["models"] else default_model
        self.max_cache = max_cache
        self.cache: OrderedDict[str, tuple[dict[str, Any], int]] = OrderedDict()
        self.diet_store = DietStore()
        self.analytics = ClickHouseAnalyticsManager()
        self.config_version: int = 1
        self.live_log: deque[dict[str, Any]] = deque(maxlen=50)

    def bump_config_version(self) -> int:
        # Monotonic counter polled by the browser extension so Desktop App filter/model edits
        # automatically re-evaluate open Instagram/LinkedIn tabs without a page reload.
        with self._lock:
            self.config_version += 1
            return self.config_version

    def _trigger_background_flush(self) -> None:
        # Single-flight guard prevents unbounded thread spawning if ClickHouse is slow/offline.
        with self._lock:
            if self._flush_in_flight:
                return
            self._flush_in_flight = True

        def _run() -> None:
            try:
                self.analytics.flush()
            finally:
                with self._lock:
                    self._flush_in_flight = False

        threading.Thread(target=_run, daemon=True).start()

    def record_live_event(
        self,
        post_dict: dict[str, Any],
        verdict: dict[str, Any],
        perception: dict[str, Any],
        media_trace: dict[str, Any],
        *,
        fast_path: bool = False,
        source: str = "post",
    ) -> None:
        ocr_chars = len(str(media_trace.get("ocrText") or ""))
        stt_chars = len(str(media_trace.get("transcript") or media_trace.get("sttText") or ""))
        entry = {
            "ts": round(time.time(), 3),
            "platform": post_dict.get("platform", "other"),
            "mediaType": post_dict.get("mediaType", "text"),
            "author": str(post_dict.get("author", ""))[:80],
            "isSponsored": bool(post_dict.get("isSponsored")),
            "isFollowing": bool(post_dict.get("isFollowing")),
            "fastPath": bool(fast_path),
            "textPreview": str(post_dict.get("text", ""))[:180],
            "altPreview": str(post_dict.get("altText", ""))[:120],
            "metaPreview": str(post_dict.get("metadataSummary", ""))[:120],
            "ocrChars": ocr_chars,
            "sttChars": stt_chars,
            "grade": perception.get("grade"),
            "flag": perception.get("flag"),
            "sev": perception.get("sev"),
            "sub": perception.get("sub"),
            "action": verdict.get("action"),
            "modelId": verdict.get("modelId"),
            "inferenceMs": verdict.get("inferenceMs"),
            "cacheHit": verdict.get("cacheHit"),
        }
        if source != "post":
            entry["source"] = source
        with self._lock:
            self.live_log.append(entry)
        if source != "post":
            # Reel frames are extra looks at a post already counted; keep them out of the stats.
            return
        self.analytics.record_classification(
            platform=str(post_dict.get("platform", "other")),
            grade=str(verdict.get("grade") or perception.get("grade") or "B"),
            flag=str(perception.get("flag") or "benign"),
            action=str(verdict.get("action") or "allow"),
            latency_ms=float(verdict.get("inferenceMs") or 0.0),
            model_version=str(verdict.get("modelId") or self.active_model),
            cache_hit=bool(verdict.get("cacheHit")),
            fast_path=bool(fast_path),
            ocr_chars=ocr_chars,
            stt_chars=stt_chars,
        )
        if (
            self.analytics.opt_in
            and self.analytics.configured
            and self.analytics.queued_count >= 10
        ):
            self._trigger_background_flush()

    def invalidate_usable_cache(self) -> None:
        with self._lock:
            self._usable = None

    def usable_models(self) -> list[str]:
        """Cached briefly: clients poll /health every few seconds."""
        now = time.monotonic()
        with self._lock:
            cached = self._usable
        if cached is None or now - cached[0] > INSTALLED_CACHE_TTL_S:
            fresh = usable_model_ids(self.registry)
            with self._lock:
                self._usable = (now, fresh)
            return list(fresh)
        return list(cached[1])

    def get_profile(self, model_id: str) -> dict[str, Any]:
        models = self.registry["models"]
        if model_id not in models:
            raise HTTPException(status_code=404, detail=f"Unknown modelId: {model_id}")
        return models[model_id]

    def cache_get(self, key: str) -> tuple[dict[str, Any], int] | None:
        with self._lock:
            if key not in self.cache:
                return None
            self.cache.move_to_end(key)
            return self.cache[key]

    def cache_set(self, key: str, value: tuple[dict[str, Any], int]) -> None:
        with self._lock:
            self.cache[key] = value
            self.cache.move_to_end(key)
            while len(self.cache) > self.max_cache:
                self.cache.popitem(last=False)

    def cache_clear(self) -> None:
        with self._lock:
            self.cache.clear()


state = BridgeState()


def _bootstrap_runtime_defaults() -> None:
    """Auto-select best installed Distil model, enable RapidOCR if installed, and warm VRAM."""
    if not os.environ.get("NUTRIGUARD_MODEL", "").strip():
        state.active_model = pick_best_installed_model(state.registry, state.usable_models())
    if (
        os.environ.get("ENABLE_OCR") is None
        and os.environ.get("NUTRIGUARD_ENABLE_OCR") is None
        and importlib.util.find_spec("rapidocr_onnxruntime") is not None
    ):
        os.environ["ENABLE_OCR"] = "1"
    threading.Thread(target=_warmup_ollama_background, args=(state.active_model,), daemon=True).start()


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    _bootstrap_runtime_defaults()
    yield


app = FastAPI(title="NutriGuard Local Offline Inference Bridge", version="1.0.0", lifespan=_lifespan)

_LOOPBACK_HOST_HEADER_RE = re.compile(r"^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?\Z")

# Aikido-safe explicit origin allowlist (never wildcard `*`). Chrome extension ids are 32 letters
# a-p; Firefox gives each installed extension a random UUID origin.
# IMPORTANT: `X-NutriGuard-Unlock` is intentionally OMITTED from `allow_headers` so browsers block
# any web page or extension from invoking desktop-signed admin/filter endpoints over CORS.
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=(
        r"^(chrome-extension://[a-p]{32}"
        r"|moz-extension://[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
        r"|http://localhost(:\d+)?|http://127\.0\.0\.1(:\d+)?)$"
    ),
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "OPTIONS"],
    allow_headers=["Content-Type"],
)


def _is_loopback_host_header(request: Request) -> bool:
    """Reject DNS-rebinding requests whose `Host` header is not a loopback address."""
    host = (request.headers.get("host") or "").strip().lower()
    if _LOOPBACK_HOST_HEADER_RE.match(host):
        return True
    # Permit Starlette's in-process ASGI TestClient (`testserver`), never reachable over TCP.
    return host == "testserver" and request.client is not None and request.client.host == "testclient"


@app.middleware("http")
async def security_guard_middleware(request: Request, call_next: Any) -> Any:
    if not _is_loopback_host_header(request):
        return JSONResponse(status_code=403, content={"detail": "Forbidden Host header."})
    # Requiring application/json on POST/PUT forces a CORS preflight, stopping CORS-simple CSRF
    # from arbitrary websites attempting form/text-plain POSTs against 127.0.0.1:8787.
    if request.method in ("POST", "PUT"):
        content_type = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
        if content_type != "application/json":
            return JSONResponse(
                status_code=415,
                content={"detail": "Content-Type must be application/json."},
            )
    response = await call_next(request)
    if (
        request.headers.get("access-control-request-private-network") == "true"
        and ("access-control-allow-origin" in response.headers or not request.headers.get("origin"))
    ):
        response.headers["Access-Control-Allow-Private-Network"] = "true"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/demo-feed")
def demo_feed() -> FileResponse:
    demo_path = REPO_ROOT / "demo-offline" / "demo-feed.html"
    if not demo_path.is_file():
        raise HTTPException(status_code=404, detail="demo-feed.html not found")
    return FileResponse(
        demo_path,
        media_type="text/html; charset=utf-8",
        headers={
            "X-Frame-Options": "DENY",
            "Content-Security-Policy": "frame-ancestors 'none'",
        },
    )


@app.get("/health")
def health() -> dict[str, Any]:
    profile = state.get_profile(state.active_model)
    lock_info = _lock_status()
    return {
        "status": "ok",
        "activeModel": state.active_model,
        "configuredModel": state.active_model,
        "configVersion": state.config_version,
        # Hide preset name (e.g. "ed_recovery") while the desktop 2FA privacy lock is engaged.
        "activePreset": None if lock_info["locked"] else state.diet_store.get().get("preset", "balanced"),
        "backend": profile["backend"],
        # Only models that can run on this machine; the full plan is in registeredModels.
        "availableModels": state.usable_models(),
        "registeredModels": list(state.registry["models"].keys()),
        "cacheSize": len(state.cache),
        "ocrEnabled": ocr_enabled_from_env(),
        # The extension only samples Reel frames when this bridge can read them (POST /classify/frame).
        "frameAnalysis": frame_ocr_available(),
        "sttEnabled": stt_enabled_from_env(),
        "clickhouseConfigured": state.analytics.configured,
        "telemetryOptIn": state.analytics.opt_in,
        "offline": True,
        # The desktop app's lock and strict mode: the extension popup locks its looser switches.
        **lock_info,
    }


def _lock_status() -> dict[str, bool]:
    lock = read_lock()
    return {"strictMode": bool(lock["strictMode"]), "locked": bool(lock["locked"])}


UnlockToken = Annotated[str | None, Header(alias=UNLOCK_HEADER)]


def _refuse_if(reason: str | None) -> None:
    if reason:
        raise HTTPException(status_code=423, detail=reason)


@app.get("/analytics/stats")
def analytics_stats(unlock_token: UnlockToken = None) -> dict[str, Any]:
    """Local zero-PII session Digital Nutrition stats & ClickHouse opt-in sink status."""
    # Guarded while locked so session flag/action counts cannot reveal active personal filters.
    _refuse_if(private_read_refusal(unlock_token))
    return state.analytics.status()


@app.get("/analytics/platforms")
def analytics_platforms(domain: str | None = None) -> dict[str, Any]:
    """Real-time ClickHouse AggregatingMergeTree platform rollups (with offline local fallback)."""
    try:
        return state.analytics.query_platform_index(domain=domain)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/analytics/benchmarks")
def analytics_benchmarks() -> dict[str, Any]:
    """ClickHouse AI benchmark leaderboard (`ai_benchmark_traces` or local frozen artifact)."""
    return state.analytics.query_benchmark_leaderboard()


@app.post("/admin/telemetry/opt-in")
def set_telemetry_opt_in(
    req: TelemetryOptInModel,
    unlock_token: UnlockToken = None,
) -> dict[str, Any]:
    # Prevent unauthorized toggling of external telemetry while locked or in strict mode.
    _refuse_if(diet_change_refusal(unlock_token))
    return state.analytics.set_opt_in(req.enabled)


@app.post("/admin/telemetry/flush")
def flush_telemetry(unlock_token: UnlockToken = None) -> dict[str, Any]:
    _refuse_if(diet_change_refusal(unlock_token))
    return state.analytics.flush()


@app.get("/live-log")
def live_log(unlock_token: UnlockToken = None) -> dict[str, Any]:
    """In-memory ring buffer of the last 50 local classifications (never written to disk)."""
    _refuse_if(private_read_refusal(unlock_token))  # hidden while the desktop app is locked
    with state._lock:
        entries = list(state.live_log)
    return {
        "count": len(entries),
        "activeModel": state.active_model,
        "configVersion": state.config_version,
        "entries": entries,
    }


@app.get("/presets")
def presets() -> dict[str, Any]:
    return {"presets": DIET_PRESETS}


@app.post("/admin/model")
def switch_model(
    req: ModelSwitchModel,
    unlock_token: UnlockToken = None,
) -> dict[str, Any]:
    # Locked or strict mode: prevent downgrading the local model (e.g. to heuristic-dev) without
    # a signed desktop-app token. BridgeKeeper signs its sync requests so restarts stay consistent.
    _refuse_if(diet_change_refusal(unlock_token))
    _ = state.get_profile(req.modelId)
    state.active_model = req.modelId
    state.cache_clear()
    # Clear the 10 s Ollama availability cache so a newly downloaded model appears immediately.
    state.invalidate_usable_cache()
    version = state.bump_config_version()
    return {"activeModel": state.active_model, "cacheCleared": True, "configVersion": version}


@app.post("/admin/cache/clear")
def clear_cache(unlock_token: UnlockToken = None) -> dict[str, Any]:
    _refuse_if(diet_change_refusal(unlock_token))
    state.cache_clear()
    # Also drop the 10 s Ollama availability cache so uninstalled models disappear immediately.
    state.invalidate_usable_cache()
    clear_media_caches()
    version = state.bump_config_version()
    return {"cacheCleared": True, "cacheSize": 0, "configVersion": version}


@app.get("/admin/diet")
def get_diet(unlock_token: UnlockToken = None) -> dict[str, Any]:
    _refuse_if(private_read_refusal(unlock_token))  # hidden while the desktop app is locked
    return {"diet": state.diet_store.get(), "configVersion": state.config_version}


@app.get("/admin/lock")
def get_lock() -> dict[str, Any]:
    return _lock_status()


@app.put("/admin/diet")
def put_diet(
    payload: dict[str, Any],
    unlock_token: UnlockToken = None,
) -> dict[str, Any]:
    # Locked or strict mode: only filters signed by the desktop app are taken.
    _refuse_if(diet_change_refusal(unlock_token))
    try:
        saved = state.diet_store.update(payload)
    except DietValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    version = state.bump_config_version()
    return {"diet": saved, "configVersion": version}


def _format_classify_response(verdict: dict[str, Any], perception: dict[str, Any]) -> dict[str, Any]:
    """Return canonical `{ verdict, perception }` plus top-level fields matching browser-extension Verdict."""
    return {
        "verdict": verdict,
        "perception": perception,
        "action": verdict["action"],
        "grade": verdict["grade"],
        "flags": verdict["flags"],
        "legacyFlags": verdict["legacyFlags"],
        "reason": verdict["reason"],
        "healthScore": verdict["healthScore"],
        # Which of the user's own topics decided the action, and whether the author is followed.
        "topic": verdict["topic"],
        "followed": verdict["followed"],
        "configVersion": state.config_version,
    }


class _ClassifyContext:
    """What every classify call resolves first: model, profile, canonical post and the user's diet."""

    __slots__ = ("model_id", "profile", "post_dict", "effective_diet", "resolved_diet")

    def __init__(self, req: ClassifyRequestModel, unlock_token: str | None) -> None:
        # When locked or in strict mode, ignore untrusted per-request diet/model overrides so no
        # local page or extension can pass a permissive diet or downgrade to heuristic-dev per request.
        allow_overrides = diet_change_refusal(unlock_token) is None
        self.model_id = (req.modelOverride if allow_overrides else None) or state.active_model
        self.profile = state.get_profile(self.model_id)
        self.post_dict = req.resolve_post()
        self.effective_diet = (
            req.diet if (allow_overrides and req.diet is not None) else state.diet_store.get()
        )
        try:
            self.resolved_diet = resolve_diet(self.effective_diet)
        except (TypeError, ValueError) as exc:
            raise HTTPException(status_code=422, detail=f"Invalid diet override: {exc}") from exc

    def followed_organic(self) -> bool:
        """Organic post from a followed account while "Always show people I follow" is on."""
        return bool(
            self.resolved_diet["alwaysShowFollowing"]
            and self.post_dict.get("isFollowing")
            and not self.post_dict.get("isSponsored")
            and not self.post_dict.get("isSuggested")
        )


def _followed_fastpath_response(
    ctx: _ClassifyContext,
    post_dict: dict[str, Any],
    media_trace: dict[str, Any],
    t0: float,
    *,
    source: str = "post",
) -> dict[str, Any]:
    """Benign perception without inference; only the user's own topics can still block the post."""
    perception = {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    verdict = apply_policy(
        perception,
        author=post_dict["author"],
        confidence=100,
        model_id=ctx.model_id,
        inference_ms=elapsed_ms,
        cache_hit=False,
        diet_override=ctx.effective_diet,
        post=post_dict,
    )
    state.record_live_event(post_dict, verdict, perception, media_trace, fast_path=True, source=source)
    return _format_classify_response(verdict, perception)


def _perceive_and_respond(
    ctx: _ClassifyContext,
    post_dict: dict[str, Any],
    media_trace: dict[str, Any],
    t0: float,
    *,
    source: str = "post",
) -> dict[str, Any]:
    """Perception (cache, sparse guard, local SLM) on an already-augmented post, then the user's diet."""
    model_id = ctx.model_id
    profile = ctx.profile
    effective_diet = ctx.effective_diet
    # Perception-level cache key intentionally excludes `diet`: the SLM outputs only user-invariant
    # perception (`grade/flag/sev/sub`), so switching presets re-evaluates in <0.1ms with 0 inference.
    cache_key = f"{model_id}:{compute_post_hash(post_dict)}"

    cached = state.cache_get(cache_key)
    if cached is not None:
        perception, confidence = cached
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        verdict = apply_policy(
            perception,
            author=post_dict["author"],
            confidence=confidence,
            model_id=model_id,
            inference_ms=elapsed_ms,
            cache_hit=True,
            diet_override=effective_diet,
            post=post_dict,
        )
        state.record_live_event(post_dict, verdict, perception, media_trace, source=source)
        return _format_classify_response(verdict, perception)

    backend = profile["backend"]
    used_fallback = False
    sparse_fast_path = False
    # Sparse-post hallucination guard: captionless video/image Reels with no OCR, speech, or ad CTA
    # short-circuit cleanly to benign Grade A instead of tempting a 350M model to guess.
    if is_sparse_empty_post(post_dict):
        perception = {"grade": "A", "flag": "benign", "sev": 0, "sub": "none"}
        confidence = 95
        sparse_fast_path = True
    elif backend == "heuristic":
        perception, confidence = heuristic_dev_classifier(post_dict)
    elif backend == "regex":
        perception, confidence = regex_baseline(post_dict)
    elif backend == "ollama":
        try:
            perception, confidence, valid, _, _ = infer_via_ollama(post_dict, profile)
            if valid is False:
                used_fallback = True
        except Exception as exc:
            # Fail-safe local fallback if Ollama daemon is restarting — never poison SLM cache!
            perception, confidence = heuristic_dev_classifier(post_dict)
            model_id = f"{model_id}:fallback"
            used_fallback = True
            _ = exc
    elif backend == "llama_server":
        try:
            perception, confidence, valid, _, _ = infer_via_llama_server(post_dict, profile)
            if valid is False:
                used_fallback = True
        except Exception:
            perception, confidence = heuristic_dev_classifier(post_dict)
            model_id = f"{model_id}:fallback"
            used_fallback = True
    else:
        raise HTTPException(status_code=500, detail=f"Unsupported backend: {backend}")

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    if not used_fallback:
        state.cache_set(cache_key, (perception, confidence))
    verdict = apply_policy(
        perception,
        author=post_dict["author"],
        confidence=confidence,
        model_id=model_id,
        inference_ms=elapsed_ms,
        cache_hit=False,
        diet_override=effective_diet,
        post=post_dict,
    )
    state.record_live_event(
        post_dict, verdict, perception, media_trace, fast_path=sparse_fast_path, source=source
    )
    return _format_classify_response(verdict, perception)


@app.post("/classify")
def classify(
    req: ClassifyRequestModel,
    unlock_token: UnlockToken = None,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    ctx = _ClassifyContext(req, unlock_token)
    image_url = req.post.imageUrl if req.post is not None else req.imageUrl
    audio_url = req.post.audioUrl if req.post is not None else req.audioUrl

    # Zero-inference <1ms fast-path for organic posts from followed accounts when the user
    # enabled "Always show posts from people I follow". Turning that setting OFF in Desktop App
    # disables this bypass and runs the full local OCR + STT + Distil SLM pipeline on them too.
    if ctx.followed_organic():
        post_dict = ctx.post_dict
        media_trace: dict[str, Any] = {"ocrText": "", "transcript": "", "skipped": "followed_fastpath"}
        if ctx.resolved_diet["customTopics"] and find_topic(ctx.resolved_diet["customTopics"], post_dict) is None:
            post_dict, media_trace = augment_post_dict(
                post_dict,
                image_url=image_url,
                audio_url=audio_url,
                enable_ocr=ocr_enabled_from_env(),
                enable_stt=stt_enabled_from_env(),
            )
        return _followed_fastpath_response(ctx, post_dict, media_trace, t0)

    post_dict, media_trace = augment_post_dict(
        ctx.post_dict,
        image_url=image_url,
        audio_url=audio_url,
        enable_ocr=ocr_enabled_from_env(),
        enable_stt=stt_enabled_from_env(),
    )
    return _perceive_and_respond(ctx, post_dict, media_trace, t0)


class FrameModel(BaseModel):
    model_config = ConfigDict(extra="ignore")
    # Playback position the frame was taken at (Reels run up to a few minutes).
    timeSec: float = Field(ge=0, le=36_000)
    # Base64 JPEG/PNG/WebP, optionally as a `data:image/...;base64,` URL. Checked again on decode.
    image: str = Field(min_length=16, max_length=(MAX_FRAME_BYTES * 4) // 3 + 64)


class FrameClassifyRequestModel(ClassifyRequestModel):
    """A `/classify` request (the post's caption and alt text) plus one frame of its video."""

    frame: FrameModel


# OCR on a frame often catches a stray letter or two from the picture itself; that's not text.
_MEANINGFUL_TEXT_RE = re.compile(r"[\W_]+")


def _frame_response(verdict_payload: dict[str, Any] | None, frame: dict[str, Any]) -> dict[str, Any]:
    if verdict_payload is None:
        return {"verdict": None, "frame": frame, "configVersion": state.config_version}
    return {**verdict_payload, "frame": frame}


@app.post("/classify/frame")
def classify_frame(
    req: FrameClassifyRequestModel,
    unlock_token: UnlockToken = None,
) -> dict[str, Any]:
    """Classify a post again with the text burned into one frame of its video.

    The browser extension grabs a frame while a Reel plays (first second, then every 15 s) and
    sends it here as a small JPEG. RapidOCR reads it on this machine; the pixels are never
    stored, logged or forwarded. Frames with no readable text return `verdict: null`, so the
    extension keeps the post's own verdict. Otherwise the answer has the `/classify` shape, and
    the extension keeps whichever verdict is worse.
    """
    t0 = time.perf_counter()
    if not frame_ocr_available():
        raise HTTPException(
            status_code=503,
            detail="Frame analysis needs local OCR: install rapidocr_onnxruntime and set ENABLE_OCR=1.",
        )
    ctx = _ClassifyContext(req, unlock_token)
    frame_info: dict[str, Any] = {"timeSec": round(float(req.frame.timeSec), 2), "ocrChars": 0}
    topics = ctx.resolved_diet["customTopics"]
    followed = ctx.followed_organic()
    if followed and not topics:
        # Followed accounts skip the content categories; nothing a frame says can change that.
        return _frame_response(None, {**frame_info, "status": "followed_fastpath"})

    try:
        image_bytes = decode_frame_image(req.frame.image)
    except FrameImageError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    try:
        ocr_text, ocr_ms, cache_hit = ocr_frame_bytes(image_bytes)
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Local OCR failed on the frame.") from exc
    frame_info.update({"ocrChars": len(ocr_text), "ocrMs": ocr_ms, "ocrCacheHit": cache_hit})
    if len(_MEANINGFUL_TEXT_RE.sub("", ocr_text)) < 3:
        return _frame_response(None, {**frame_info, "status": "no_text"})

    post_dict = append_ocr_text(ctx.post_dict, ocr_text)
    media_trace: dict[str, Any] = {"ocrText": ocr_text, "transcript": "", "frameSec": frame_info["timeSec"]}
    if followed:
        payload = _followed_fastpath_response(ctx, post_dict, media_trace, t0, source="frame")
    else:
        payload = _perceive_and_respond(ctx, post_dict, media_trace, t0, source="frame")
    return _frame_response(payload, {**frame_info, "status": "ok"})


def _warmup_ollama_background(model_id: str) -> None:
    """Preload active Ollama model into VRAM asynchronously so Post #1 avoids cold-start lag."""
    try:
        profile = state.get_profile(model_id)
        if profile.get("backend") != "ollama":
            return
        infer_via_ollama(
            {
                "platform": "instagram",
                "author": "@warmup",
                "text": "Morning coffee walk in Berlin.",
                "altText": "",
                "metadataSummary": "",
                "mediaType": "text",
                "isSponsored": False,
            },
            profile,
            timeout_s=60.0,
        )
    except Exception as exc:
        import logging

        logging.getLogger(__name__).debug("Background Ollama warmup skipped: %s", exc)


if __name__ == "__main__":
    import uvicorn

    _bootstrap_runtime_defaults()

    host = os.environ.get("NUTRIGUARD_BRIDGE_HOST", "127.0.0.1")
    if host not in ("127.0.0.1", "localhost"):
        raise ValueError("Refusing to bind local bridge outside loopback (127.0.0.1).")
    port = int(os.environ.get("NUTRIGUARD_BRIDGE_PORT", "8787"))
    uvicorn.run(app, host=host, port=port, log_level="info")
