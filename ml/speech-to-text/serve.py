"""Local HTTP endpoint for the extension: POST an Instagram audioUrl, get the transcript back.

    python serve.py            # listens on http://127.0.0.1:8788

    POST /transcribe   Content-Type: application/json
         {"audioUrl": "https://…cdninstagram.com/…", "language": "any", "maxSeconds": 15,
          "engine": "local"}                       # engine optional: "local" or "gradium"
      →  200 {"text": "...", "segments": [...], "engine": "whisper-base", "sttMs": 900, ...}
         400 bad input · 403 wrong Host · 415 not JSON · 502 download/transcription failed
    GET  /health  →  200 {"ok": true, "default": "local", "engines": {...}}

Call it from the extension's background service worker (host_permissions for
http://127.0.0.1:8788/*). The local engine is offline; "gradium" is only available when
GRADIUM_API_KEY is set, and sends the audio to Gradium.
"""

from __future__ import annotations

import json
import threading
import time
import urllib.parse
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from stt import (
    DEFAULT_MAX_SECONDS,
    ENGINE_NAMES,
    MAX_SECONDS_LIMIT,
    Engine,
    GradiumEngine,
    LocalWhisperEngine,
    TranscriptionError,
    check_language,
    is_allowed_media_url,
    setting,
    transcribe_url,
)

HOST = "127.0.0.1"
MAX_BODY_BYTES = 16 * 1024
CACHE_SIZE = 500


class _TranscriptCache:
    """The same Reel is often requested twice (Instagram rebuilds posts); don't redo it."""

    def __init__(self, size: int) -> None:
        self._items: OrderedDict[tuple, dict] = OrderedDict()
        self._size = size
        self._lock = threading.Lock()

    def get(self, key: tuple) -> dict | None:
        with self._lock:
            value = self._items.get(key)
            if value is not None:
                self._items.move_to_end(key)
            return value

    def put(self, key: tuple, value: dict) -> None:
        with self._lock:
            self._items[key] = value
            self._items.move_to_end(key)
            while len(self._items) > self._size:
                self._items.popitem(last=False)


def cache_key(engine: str, audio_url: str, language: str, max_seconds: float) -> tuple:
    # The query string holds expiring signatures; the path identifies the file.
    return (engine, urllib.parse.urlsplit(audio_url).path, language, max_seconds)


def parse_request(body: bytes, default_engine: str) -> tuple[str, str, str, float]:
    """Validate the JSON body → (engine, audioUrl, language, maxSeconds).
    Raises ValueError with a message that is safe to return."""
    try:
        payload = json.loads(body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise ValueError("body must be JSON") from None
    if not isinstance(payload, dict):
        raise ValueError("body must be a JSON object")
    audio_url = payload.get("audioUrl")
    if not isinstance(audio_url, str) or not is_allowed_media_url(audio_url):
        raise ValueError("audioUrl must be an https link on Instagram's CDN")
    engine = payload.get("engine", default_engine)
    if engine not in ENGINE_NAMES:
        raise ValueError(f"engine must be one of {list(ENGINE_NAMES)}")
    language = payload.get("language", "any")
    if not isinstance(language, str):
        raise ValueError("language must be a string")
    check_language(engine, language)
    max_seconds = payload.get("maxSeconds", DEFAULT_MAX_SECONDS)
    if isinstance(max_seconds, bool) or not isinstance(max_seconds, (int, float)):
        raise ValueError("maxSeconds must be a number")
    if not 1 <= max_seconds <= MAX_SECONDS_LIMIT:
        raise ValueError(f"maxSeconds must be between 1 and {MAX_SECONDS_LIMIT:g}")
    return engine, audio_url, language, float(max_seconds)


class Handler(BaseHTTPRequestHandler):
    server_version = "nutriguard-stt"
    sys_version = ""
    cache = _TranscriptCache(CACHE_SIZE)
    engines: dict[str, Engine] = {}
    default_engine = "local"

    def do_GET(self) -> None:  # noqa: N802
        if not self._host_ok():
            return self._send(403, {"error": "forbidden host"})
        if self.path == "/health":
            engines = {key: engine.name for key, engine in self.engines.items()}
            return self._send(200, {"ok": True, "default": self.default_engine, "engines": engines})
        self._send(404, {"error": "not found"})

    def do_POST(self) -> None:  # noqa: N802
        started = time.perf_counter()
        if not self._host_ok():
            return self._send(403, {"error": "forbidden host"})
        if self.path != "/transcribe":
            return self._send(404, {"error": "not found"})
        # Requiring JSON makes browsers send a CORS preflight, which we never answer, so web
        # pages can't use this endpoint through the user's browser.
        content_type = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if content_type != "application/json":
            return self._send(415, {"error": "Content-Type must be application/json"})
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        if not 0 < length <= MAX_BODY_BYTES:
            return self._send(400, {"error": "missing or oversized body"})
        try:
            engine_name, audio_url, language, max_seconds = parse_request(
                self.rfile.read(length), self.default_engine
            )
        except ValueError as err:
            return self._send(400, {"error": str(err)})
        engine = self.engines.get(engine_name)
        if engine is None:
            return self._send(400, {"error": f"engine {engine_name!r} is not configured"})

        key = cache_key(engine_name, audio_url, language, max_seconds)
        cached = self.cache.get(key)
        if cached is not None:
            return self._send(200, {**cached, "cached": True})
        try:
            result = transcribe_url(audio_url, engine, language, max_seconds).to_json()
        except TranscriptionError as err:
            return self._send(502, {"error": str(err)})
        self.cache.put(key, result)
        self._send(200, {**result, "totalMs": round((time.perf_counter() - started) * 1000)})

    def _host_ok(self) -> bool:
        """Reject DNS-rebinding requests: only our own loopback names are accepted."""
        host = (self.headers.get("Host") or "").lower()
        port = self.server.server_port
        return host in {f"127.0.0.1:{port}", f"localhost:{port}"}

    def _send(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


def load_engines() -> dict[str, Engine]:
    engines: dict[str, Engine] = {}
    local = LocalWhisperEngine()
    local.warm_up()  # first call is slow; do it before the first real request
    engines["local"] = local
    if setting("GRADIUM_API_KEY"):
        engines["gradium"] = GradiumEngine()
    return engines


def main() -> None:
    Handler.engines = load_engines()
    Handler.default_engine = setting("STT_ENGINE", "local").lower()
    if Handler.default_engine not in Handler.engines:
        raise SystemExit(f"STT_ENGINE={Handler.default_engine!r} is not available")
    port = int(setting("STT_PORT", "8788"))
    server = ThreadingHTTPServer((HOST, port), Handler)
    names = ", ".join(f"{k} ({e.name})" for k, e in Handler.engines.items())
    print(f"Speech-to-text on http://{HOST}:{port}  default: {Handler.default_engine}  engines: {names}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
