"""Speech-to-text for Instagram Reels and video ads: local Whisper by default, Gradium optional.

Takes the `audioUrl` the Instagram preload tap provides (an audio-only AAC-in-MP4 track on
Instagram's CDN), decodes the first seconds locally and transcribes them, so the classifier
can read what is said in a video next to its caption.

Engines:
  local    faster-whisper on the CPU (default). Offline: the audio never leaves the laptop.
  gradium  Gradium's cloud API. Needs GRADIUM_API_KEY; the audio is sent to Gradium.

    python stt.py <audio-url-or-local-file> [--engine local|gradium] [--language any] [--max-seconds 15]

Settings come from environment variables or a `.env` file next to this script (see
.env.example). The Gradium key is never printed or logged.
"""

from __future__ import annotations

import argparse
import functools
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import wave
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable, Protocol

DEFAULT_MAX_SECONDS = 15.0  # most Reels and ads make their point early
MAX_SECONDS_LIMIT = 120.0
MIN_AUDIO_SECONDS = 0.2  # shorter than this: nothing to transcribe
MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024
ALLOWED_HOST_SUFFIXES = (".cdninstagram.com", ".fbcdn.net")
USER_AGENT = "nutriguard-stt/0.2"

GRADIUM_ASR_URL = "https://api.gradium.ai/api/speech/asr"
GRADIUM_LANGUAGES = frozenset({"any", "en", "fr", "de", "es", "pt"})
# Gradium's look-ahead in 80 ms frames. Its REST default is 50 (4 s); 16 gave the same
# transcript 1.5 s faster (6.9 s → 5.4 s for a 13.5 s clip).
GRADIUM_DELAY_IN_FRAMES = 16


class TranscriptionError(Exception):
    """Download, decoding or the engine failed. The message never contains the API key."""


# --- Settings --------------------------------------------------------------------------------


@functools.lru_cache(maxsize=1)
def _env_file() -> dict[str, str]:
    path = Path(__file__).with_name(".env")
    values: dict[str, str] = {}
    if path.is_file():
        for line in path.read_text(encoding="utf-8").splitlines():
            name, sep, value = line.partition("=")
            if sep and not name.strip().startswith("#"):
                values[name.strip()] = value.strip().strip("'\"")
    return values


def setting(name: str, default: str = "") -> str:
    """Environment variable first, then .env, then `default`."""
    value = os.environ.get(name)
    if value is None:
        value = _env_file().get(name)
    return value.strip() if value else default


# --- Results ---------------------------------------------------------------------------------


@dataclass
class Segment:
    text: str
    start_s: float | None = None
    stop_s: float | None = None


@dataclass
class Transcript:
    text: str
    segments: list[Segment] = field(default_factory=list)
    audio_seconds: float = 0.0
    language: str = "any"
    detected_language: str | None = None
    engine: str = ""
    download_ms: int = 0
    stt_ms: int = 0

    def to_json(self) -> dict:
        """camelCase shape for the extension."""
        return {
            "text": self.text,
            "segments": [
                {"text": s.text, "startS": s.start_s, "stopS": s.stop_s} for s in self.segments
            ],
            "audioSeconds": round(self.audio_seconds, 2),
            "language": self.language,
            "detectedLanguage": self.detected_language,
            "engine": self.engine,
            "downloadMs": self.download_ms,
            "sttMs": self.stt_ms,
        }


def join_segments(segments: list[Segment]) -> str:
    return " ".join(s.text.strip() for s in segments if s.text.strip())


# --- Download (SSRF-safe) --------------------------------------------------------------------


def is_allowed_media_url(url: str) -> bool:
    """Only https links on Instagram's CDN (default port, no userinfo), so callers can't make us fetch other addresses."""
    if not isinstance(url, str):
        return False
    cleaned = url.strip()
    if not cleaned or len(cleaned) > 4096 or any(ch in cleaned for ch in ("\r", "\n", "\x00", "\t", " ")):
        return False
    try:
        parsed = urllib.parse.urlsplit(cleaned)
        port = parsed.port
    except ValueError:
        return False
    if parsed.scheme != "https" or parsed.username is not None or parsed.password is not None:
        return False
    if port not in (None, 443):
        return False
    host = (parsed.hostname or "").lower()
    if not host or host.startswith(".") or host.endswith(".") or ".." in host:
        return False
    decoded_path = urllib.parse.unquote(parsed.path or "")
    if ".." in parsed.path or ".." in decoded_path or "\\" in decoded_path:
        return False
    return any(host.endswith(suffix) or host == suffix[1:] for suffix in ALLOWED_HOST_SUFFIXES)


class _CheckedRedirects(urllib.request.HTTPRedirectHandler):
    # Instagram's CDN frequently redirects across regional edge nodes; re-check every hop
    # against the same HTTPS CDN allowlist so an attacker can never pivot off-CDN (SSRF).
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D102
        if not is_allowed_media_url(newurl):
            raise TranscriptionError("refused a redirect away from Instagram's CDN")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class _NoRedirects(urllib.request.HTTPRedirectHandler):
    # Block all HTTP 3xx redirects when sending API keys so `x-api-key` can never leak off-host.
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D102
        raise TranscriptionError("refused unexpected HTTP redirect from transcription API")


_opener = urllib.request.build_opener(_CheckedRedirects)
_no_redirect_opener = urllib.request.build_opener(_NoRedirects)


def download_audio(url: str, max_bytes: int = MAX_DOWNLOAD_BYTES, timeout: float = 5) -> bytes:
    # Short timeout on purpose: a stuck download should fail fast so the post keeps its
    # caption-based verdict, rather than the transcript arriving long after it's on screen.
    cleaned = url.strip() if isinstance(url, str) else ""
    if not is_allowed_media_url(cleaned):
        raise TranscriptionError("audioUrl must be an https link on Instagram's CDN")
    request = urllib.request.Request(cleaned, headers={"User-Agent": USER_AGENT})
    try:
        with _opener.open(request, timeout=timeout) as response:
            data = response.read(max_bytes + 1)
    except urllib.error.HTTPError as err:
        raise TranscriptionError(f"audio download failed: HTTP {err.code}") from None
    except (urllib.error.URLError, TimeoutError, OSError):
        raise TranscriptionError("audio download failed: network error") from None
    if len(data) > max_bytes:
        raise TranscriptionError("audio file is too large")
    return data


# --- Decoding --------------------------------------------------------------------------------


def decode_pcm16(data: bytes, sample_rate: int, max_seconds: float = DEFAULT_MAX_SECONDS) -> bytes:
    """Any audio/video container (AAC-in-MP4, WAV, MP3, …) → mono 16-bit PCM, trimmed.

    Privacy choice: decodes strictly in memory via BytesIO + PyAV so private Reel audio is never
    written to /tmp or left behind on disk if the process crashes.
    """
    import av  # PyAV bundles its own FFmpeg, no system install needed

    limit = int(max_seconds * sample_rate) * 2
    pcm = bytearray()
    try:
        with av.open(io.BytesIO(data)) as container:
            stream = next((s for s in container.streams if s.type == "audio"), None)
            if stream is None:
                raise TranscriptionError("the file has no audio track")
            resampler = av.AudioResampler(format="s16", layout="mono", rate=sample_rate)
            for frame in container.decode(stream):
                for out in resampler.resample(frame):
                    pcm += bytes(out.planes[0])[: out.samples * 2]
                if len(pcm) >= limit:
                    break
            else:
                for out in resampler.resample(None):  # flush
                    pcm += bytes(out.planes[0])[: out.samples * 2]
    except TranscriptionError:
        raise
    except Exception:  # PyAV raises several error types for broken input
        raise TranscriptionError("could not decode audio stream") from None
    return bytes(pcm[:limit])


def pcm_to_wav(pcm: bytes, sample_rate: int) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(pcm)
    return buffer.getvalue()


# --- Engines ---------------------------------------------------------------------------------


def check_language(engine: str, language: str) -> None:
    """Raises ValueError (safe to show) if `engine` can't take `language`."""
    if engine == "gradium":
        if language not in GRADIUM_LANGUAGES:
            raise ValueError(f"Gradium supports only {sorted(GRADIUM_LANGUAGES)}")
    elif language != "any" and not re.fullmatch(r"[a-z]{2,3}", language or ""):
        raise ValueError('language must be "any" or a language code such as "en", "de", "tr"')


class Engine(Protocol):
    name: str

    def transcribe(self, data: bytes, language: str, max_seconds: float) -> Transcript: ...


# Phrases Whisper is known to invent on music or silence (normalized: lowercase, no punctuation).
_HALLUCINATIONS = frozenset({
    "thank you", "thank you very much", "thanks for watching", "thank you for watching",
    "music", "you", "bye", "vielen dank", "vielen dank fürs zuschauen", "danke fürs zuschauen",
})


def is_hallucination(
    text: str, no_speech_prob: float = 0.0, avg_logprob: float = 0.0, compression_ratio: float = 0.0
) -> bool:
    normalized = re.sub(r"[\W_]+", " ", text.lower()).strip()
    return (
        not normalized  # only symbols such as "♪"
        or normalized in _HALLUCINATIONS
        or normalized.startswith("untertitel")  # "Untertitel im Auftrag des ZDF", "… Amara.org"
        or "amara org" in normalized
        or (no_speech_prob > 0.6 and avg_logprob < -1.0)  # Whisper's own "probably not speech"
        or compression_ratio > 2.4  # repetition loop ("OOOO…", "Ko! Ko! Ko!"), Whisper's own limit
    )


class LocalWhisperEngine:
    """faster-whisper on the CPU (int8). Measured on an i7-1165G7: base ≈ 0.7–1.1 s per Reel."""

    sample_rate = 16_000

    def __init__(self, model_size: str | None = None, threads: int | None = None) -> None:
        import threading
        from faster_whisper import WhisperModel

        self.model_size = model_size or setting("WHISPER_MODEL", "base")
        self.name = f"whisper-{self.model_size}"
        self._infer_lock = threading.Lock()
        self._model = WhisperModel(
            self.model_size,
            device="cpu",
            compute_type="int8",
            cpu_threads=threads or int(setting("WHISPER_THREADS", "4")),
        )

    def warm_up(self) -> None:
        import numpy as np

        with self._infer_lock:
            list(self._model.transcribe(np.zeros(self.sample_rate, dtype=np.float32), beam_size=1)[0])

    def transcribe(
        self, data: bytes, language: str = "any", max_seconds: float = DEFAULT_MAX_SECONDS
    ) -> Transcript:
        import numpy as np

        check_language("local", language)
        pcm = decode_pcm16(data, self.sample_rate, max_seconds)
        audio_seconds = len(pcm) / 2 / self.sample_rate
        if audio_seconds < MIN_AUDIO_SECONDS:
            return Transcript("", [], audio_seconds, language, None, self.name)
        audio = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
        started = time.perf_counter()
        try:
            with self._infer_lock:
                segments, info = self._model.transcribe(
                    audio,
                    language=None if language == "any" else language,
                    beam_size=1,  # greedy: fastest, accuracy was fine for classification
                    vad_filter=True,  # skips music/silence quickly
                    condition_on_previous_text=False,  # fewer repetition loops
                    # One pass, no retries at higher temperatures. Retries only help on audio Whisper
                    # can't read anyway (chanting, singing) and took a music Reel from 2 s to 13 s.
                    temperature=0.0,
                )
                kept = [
                    Segment(s.text.strip(), round(s.start, 2), round(s.end, 2))
                    for s in segments  # lazy: decoding happens while iterating
                    if not is_hallucination(s.text, s.no_speech_prob, s.avg_logprob, s.compression_ratio)
                ]
        except ValueError as err:  # e.g. a language code Whisper doesn't know
            raise TranscriptionError(f"Whisper rejected the request: {err}") from None
        stt_ms = round((time.perf_counter() - started) * 1000)
        detected = info.language if kept else None
        return Transcript(
            join_segments(kept), kept, audio_seconds, language, detected, self.name, 0, stt_ms
        )


class GradiumEngine:
    """Gradium's cloud speech-to-text (REST). The audio is sent to Gradium."""

    name = "gradium"
    sample_rate = 24_000  # Gradium's native rate

    def __init__(self, api_key: str | None = None) -> None:
        self._api_key = api_key or setting("GRADIUM_API_KEY")
        if not self._api_key:
            raise TranscriptionError("GRADIUM_API_KEY is not set (see .env.example)")

    def transcribe(
        self, data: bytes, language: str = "any", max_seconds: float = DEFAULT_MAX_SECONDS
    ) -> Transcript:
        check_language("gradium", language)
        pcm = decode_pcm16(data, self.sample_rate, max_seconds)
        audio_seconds = len(pcm) / 2 / self.sample_rate
        if audio_seconds < MIN_AUDIO_SECONDS:  # don't spend credits on nothing
            return Transcript("", [], audio_seconds, language, None, self.name)
        started = time.perf_counter()
        segments = self._request(pcm, language)
        stt_ms = round((time.perf_counter() - started) * 1000)
        return Transcript(
            join_segments(segments), segments, audio_seconds, language, None, self.name, 0, stt_ms
        )

    def _request(self, pcm: bytes, language: str, timeout: float = 60) -> list[Segment]:
        config = {"language": language, "delay_in_frames": GRADIUM_DELAY_IN_FRAMES}
        query = urllib.parse.urlencode({"json_config": json.dumps(config)})
        request = urllib.request.Request(
            f"{GRADIUM_ASR_URL}?{query}",
            data=pcm_to_wav(pcm, self.sample_rate),
            method="POST",
            headers={
                "x-api-key": self._api_key,
                "Content-Type": "audio/wav",
                "User-Agent": USER_AGENT,
            },
        )
        try:
            with _no_redirect_opener.open(request, timeout=timeout) as response:
                return parse_gradium_stream(response)
        except urllib.error.HTTPError as err:
            raise TranscriptionError(f"Gradium HTTP {err.code}") from None
        except (urllib.error.URLError, TimeoutError, OSError):
            raise TranscriptionError("Gradium request failed: network error") from None


def parse_gradium_stream(lines: Iterable[bytes | str]) -> list[Segment]:
    """Gradium answers with NDJSON: `text` items (with start_s), `end_text` (stop_s), `error`."""
    segments: list[Segment] = []
    for raw in lines:
        line = (raw.decode("utf-8", "replace") if isinstance(raw, bytes) else raw).strip()
        if not line:
            continue
        try:
            message = json.loads(line)
        except json.JSONDecodeError:
            continue
        kind = message.get("type")
        if kind == "text" and isinstance(message.get("text"), str):
            segments.append(Segment(message["text"], message.get("start_s")))
        elif kind == "end_text" and segments and segments[-1].stop_s is None:
            segments[-1].stop_s = message.get("stop_s")
        elif kind == "error":
            raise TranscriptionError(f"Gradium error: {message.get('message', 'unknown')}")
    return segments


ENGINE_NAMES = ("local", "gradium")


def create_engine(name: str | None = None) -> Engine:
    name = (name or setting("STT_ENGINE", "local")).lower()
    if name == "local":
        return LocalWhisperEngine()
    if name == "gradium":
        return GradiumEngine()
    raise TranscriptionError(f"unknown engine {name!r}; use one of {ENGINE_NAMES}")


def transcribe_url(
    url: str, engine: Engine, language: str = "any", max_seconds: float = DEFAULT_MAX_SECONDS
) -> Transcript:
    """Download an Instagram CDN audio track and transcribe its first `max_seconds`."""
    max_seconds = max(1.0, min(float(max_seconds), MAX_SECONDS_LIMIT))
    started = time.perf_counter()
    data = download_audio(url)
    download_ms = round((time.perf_counter() - started) * 1000)
    transcript = engine.transcribe(data, language, max_seconds)
    transcript.download_ms = download_ms
    return transcript


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("source", help="Instagram CDN audio URL, or a local audio/video file")
    parser.add_argument("--engine", choices=ENGINE_NAMES, default=None, help="default: STT_ENGINE or local")
    parser.add_argument("--language", default="any", help='"any" or a code like en, de, tr')
    parser.add_argument("--max-seconds", type=float, default=DEFAULT_MAX_SECONDS)
    args = parser.parse_args(argv)
    try:
        engine = create_engine(args.engine)
        if args.source.startswith("https://"):
            transcript = transcribe_url(args.source, engine, args.language, args.max_seconds)
        else:
            data = Path(args.source).read_bytes()
            transcript = engine.transcribe(data, args.language, args.max_seconds)
    except (TranscriptionError, ValueError, OSError) as err:
        print(f"error: {err}", file=sys.stderr)
        return 1
    print(json.dumps(transcript.to_json(), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
