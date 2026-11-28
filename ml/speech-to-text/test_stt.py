"""Tests without network access or API keys.

    .venv/bin/python -m unittest -v test_stt.py

The local Whisper test runs only when the "base" model is already downloaded.
"""

from __future__ import annotations

import io
import json
import math
import os
import struct
import threading
import unittest
import urllib.error
import urllib.request
import wave
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock

import serve
import stt


def make_wav(seconds: float, rate: int = 44_100, channels: int = 2, tone_hz: float = 440) -> bytes:
    frames = bytearray()
    for i in range(int(seconds * rate)):
        sample = int(8000 * math.sin(2 * math.pi * tone_hz * i / rate))
        frames += struct.pack("<h", sample) * channels
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(channels)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes(bytes(frames))
    return buffer.getvalue()


class UrlAllowlistTest(unittest.TestCase):
    def test_accepts_instagram_cdn_https(self):
        self.assertTrue(stt.is_allowed_media_url("https://scontent-ber1-1.cdninstagram.com/o1/v/a.mp4?x=1"))
        self.assertTrue(stt.is_allowed_media_url("https://instagram.fber1-1.fna.fbcdn.net/v/a.mp4"))

    def test_rejects_everything_else(self):
        for url in [
            "http://scontent.cdninstagram.com/a.mp4",  # not https
            "https://cdninstagram.com.evil.example/a.mp4",
            "https://evilcdninstagram.com/a.mp4",
            "https://127.0.0.1/a.mp4",
            "file:///etc/passwd",
            "not a url",
        ]:
            self.assertFalse(stt.is_allowed_media_url(url), url)

    def test_download_refuses_before_any_request(self):
        with self.assertRaises(stt.TranscriptionError):
            stt.download_audio("https://169.254.169.254/latest/meta-data")


class DecodeTest(unittest.TestCase):
    def test_resamples_to_mono_at_the_requested_rate_and_trims(self):
        for rate in (16_000, 24_000):
            pcm = stt.decode_pcm16(make_wav(3.0), rate, max_seconds=1.0)
            self.assertEqual(len(pcm), rate * 2, rate)  # exactly 1 s of 16-bit mono

    def test_short_audio_is_kept_whole(self):
        pcm = stt.decode_pcm16(make_wav(0.5, rate=24_000, channels=1), 16_000, max_seconds=15)
        self.assertAlmostEqual(len(pcm) / 2 / 16_000, 0.5, delta=0.05)

    def test_garbage_raises_transcription_error(self):
        with self.assertRaises(stt.TranscriptionError):
            stt.decode_pcm16(b"definitely not audio", 16_000)

    def test_wav_header(self):
        with wave.open(io.BytesIO(stt.pcm_to_wav(b"\x00\x00" * 240, 24_000))) as wav:
            self.assertEqual((wav.getnchannels(), wav.getsampwidth(), wav.getframerate()), (1, 2, 24_000))
            self.assertEqual(wav.getnframes(), 240)


class LanguageTest(unittest.TestCase):
    def test_local_accepts_any_whisper_style_code(self):
        for language in ("any", "en", "de", "tr", "yue"):
            stt.check_language("local", language)

    def test_local_rejects_free_text(self):
        for language in ("english", "", "DE", "en-US"):
            with self.assertRaises(ValueError, msg=language):
                stt.check_language("local", language)

    def test_gradium_only_takes_its_five_languages(self):
        stt.check_language("gradium", "de")
        with self.assertRaises(ValueError):
            stt.check_language("gradium", "tr")


class HallucinationFilterTest(unittest.TestCase):
    def test_known_phrases_and_symbols_are_dropped(self):
        for text in ["Thank you.", " [Music] ", "♪♪", "Untertitel im Auftrag des ZDF, 2017", "Vielen Dank."]:
            self.assertTrue(stt.is_hallucination(text), text)

    def test_low_confidence_non_speech_is_dropped(self):
        self.assertTrue(stt.is_hallucination("Hello there", no_speech_prob=0.8, avg_logprob=-1.4))

    def test_repetition_loops_are_dropped(self):
        self.assertTrue(stt.is_hallucination("O" * 200, 0.55, -0.12, compression_ratio=18.6))

    def test_real_speech_is_kept(self):
        self.assertFalse(stt.is_hallucination("Guaranteed 10x returns, DM me now", 0.1, -0.3))


class GradiumTest(unittest.TestCase):
    def test_stream_parsing(self):
        lines = [
            b'{"type":"ready","sample_rate":24000}',
            b'{"type":"text","text":"Guaranteed","start_s":0.4,"stream_id":0}',
            b'{"type":"text","text":" returns","start_s":0.9,"stream_id":0}',
            b'{"type":"end_text","stop_s":1.6,"stream_id":0}',
            b"",
            b"not json",
        ]
        segments = stt.parse_gradium_stream(lines)
        self.assertEqual(stt.join_segments(segments), "Guaranteed returns")
        self.assertEqual(segments[1].stop_s, 1.6)

    def test_error_message_raises(self):
        with self.assertRaises(stt.TranscriptionError):
            stt.parse_gradium_stream([b'{"type":"error","message":"API key is revoked"}'])

    def test_missing_key_is_reported(self):
        with mock.patch.dict(os.environ, {"GRADIUM_API_KEY": ""}):
            with self.assertRaises(stt.TranscriptionError):
                stt.GradiumEngine()


WHISPER_BASE_CACHED = (Path.home() / ".cache/huggingface/hub/models--Systran--faster-whisper-base").is_dir()


@unittest.skipUnless(WHISPER_BASE_CACHED, "Whisper base model not downloaded yet")
class LocalWhisperTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = stt.LocalWhisperEngine("base")

    def test_a_tone_gives_no_text(self):
        transcript = self.engine.transcribe(make_wav(3.0), "any")
        self.assertEqual(transcript.text, "")
        self.assertEqual(transcript.engine, "whisper-base")

    def test_too_short_audio_skips_the_model(self):
        transcript = self.engine.transcribe(make_wav(0.1, rate=16_000, channels=1), "any")
        self.assertEqual((transcript.text, transcript.stt_ms), ("", 0))


class FakeEngine:
    name = "fake-engine"

    def transcribe(self, data, language, max_seconds):  # pragma: no cover - not reached
        raise AssertionError("transcribe_url is patched in these tests")


class ServerTest(unittest.TestCase):
    URL = "https://scontent.cdninstagram.com/a.mp4?sig=1"

    @classmethod
    def setUpClass(cls):
        serve.Handler.engines = {"local": FakeEngine()}
        serve.Handler.default_engine = "local"
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), serve.Handler)
        cls.port = cls.server.server_port
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    FIREFOX_EXTENSION = "moz-extension://0f6c2a4e-1d2b-4c3d-9e8f-1234567890ab"

    def raw_request(self, method, path, body=None, headers=None):
        """→ (status, response headers, body bytes)"""
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}", data=body, method=method, headers=headers or {}
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, resp.headers, resp.read()
        except urllib.error.HTTPError as err:
            with err:
                return err.code, err.headers, err.read()

    def request(self, method, path, body=None, headers=None):
        status, _, data = self.raw_request(method, path, body, headers)
        return status, json.loads(data)

    def preflight(self, origin):
        return self.raw_request("OPTIONS", "/transcribe", headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        })

    def post(self, payload, content_type="application/json", host=None):
        headers = {"Content-Type": content_type}
        if host:
            headers["Host"] = host
        return self.request("POST", "/transcribe", json.dumps(payload).encode(), headers)

    def test_health_lists_engines(self):
        self.assertEqual(
            self.request("GET", "/health"),
            (200, {"ok": True, "default": "local", "engines": {"local": "fake-engine"}}),
        )

    def test_transcribes_and_caches(self):
        result = stt.Transcript("hello", [], 2.0, "any", "en", "fake-engine")
        with mock.patch.object(serve, "transcribe_url", return_value=result) as fake:
            first = self.post({"audioUrl": self.URL})
            second = self.post({"audioUrl": self.URL.replace("sig=1", "sig=2")})  # same file
        self.assertEqual((first[0], first[1]["text"], first[1]["engine"]), (200, "hello", "fake-engine"))
        self.assertTrue(second[1]["cached"])
        self.assertEqual(fake.call_count, 1)

    def test_rejects_non_instagram_url(self):
        status, body = self.post({"audioUrl": "https://example.com/a.mp4"})
        self.assertEqual(status, 400)
        self.assertIn("Instagram", body["error"])

    def test_rejects_bad_language_and_length(self):
        self.assertEqual(self.post({"audioUrl": self.URL, "language": "english"})[0], 400)
        self.assertEqual(self.post({"audioUrl": self.URL, "maxSeconds": 0})[0], 400)
        self.assertEqual(self.post({"audioUrl": self.URL, "maxSeconds": True})[0], 400)

    def test_unconfigured_engine_is_refused(self):
        status, body = self.post({"audioUrl": self.URL, "engine": "gradium", "language": "de"})
        self.assertEqual(status, 400)
        self.assertIn("not configured", body["error"])

    def test_requires_json_content_type(self):
        self.assertEqual(self.post({"audioUrl": self.URL}, content_type="text/plain")[0], 415)

    def test_rejects_foreign_host_header(self):
        self.assertEqual(self.post({"audioUrl": self.URL}, host="evil.example")[0], 403)

    def test_preflight_is_approved_for_browser_extensions(self):
        for origin in (self.FIREFOX_EXTENSION, "chrome-extension://" + "a" * 32):
            status, headers, _ = self.preflight(origin)
            self.assertEqual(status, 204, origin)
            self.assertEqual(headers["Access-Control-Allow-Origin"], origin)
            self.assertIn("Content-Type", headers["Access-Control-Allow-Headers"])

    def test_preflight_is_refused_for_web_pages(self):
        for origin in ("https://www.instagram.com", "https://evil.example", "null", "moz-extension://x"):
            status, headers, _ = self.preflight(origin)
            self.assertEqual(status, 403, origin)
            self.assertNotIn("Access-Control-Allow-Origin", headers)

    def test_cors_header_only_for_extensions(self):
        with mock.patch.object(serve, "transcribe_url", return_value=stt.Transcript("", [], 1.0, "any", None, "x")):
            url = self.URL.replace("a.mp4", "cors.mp4")
            body = json.dumps({"audioUrl": url}).encode()
            _, from_extension, _ = self.raw_request("POST", "/transcribe", body, {
                "Content-Type": "application/json", "Origin": self.FIREFOX_EXTENSION})
            _, from_page, _ = self.raw_request("POST", "/transcribe", body, {
                "Content-Type": "application/json", "Origin": "https://evil.example"})
        self.assertEqual(from_extension["Access-Control-Allow-Origin"], self.FIREFOX_EXTENSION)
        self.assertNotIn("Access-Control-Allow-Origin", from_page)


if __name__ == "__main__":
    unittest.main()
