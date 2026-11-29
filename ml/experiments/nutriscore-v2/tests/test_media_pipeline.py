"""Unit & integration tests for the offline OCR + Whisper media augmentation pipeline.

Covers:
  - Strict SSRF rejection (HTTP, private IPs, 169.254.169.254, suffix spoofing,
    credential confusion, redirect attacks via _NoRedirectHandler, 2 MB payload cap,
    and non-loopback STT_BRIDGE_URL)
  - Path-normalized LRU cache hits (stripping expiring query tokens across CDN edges)
  - Mocked local :8788/transcribe happy path & silent offline fallback
  - Real local Pillow-rendered meme image OCR extraction via RapidOCR ONNX in-process
  - Sub-millisecond graceful no-op when enable_ocr=False and enable_stt=False
"""

from __future__ import annotations

import email.message
import importlib.util
import io
import json
import os
import sys
import time
import unittest
import urllib.error
import urllib.request
import urllib.response
from pathlib import Path
from typing import Any
from unittest import mock

from PIL import Image, ImageDraw, ImageFont

ML_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML_DIR))

import media_augment  # noqa: E402
from heuristics import regex_baseline  # noqa: E402
from prompt_format import format_post_prompt  # noqa: E402


# Arial on Windows/macOS, DejaVu/Liberation on Linux. Pillow's tiny default bitmap font makes
# RapidOCR drop the spaces between words, so it is only the last resort.
_MEME_FONTS = (
    "arial.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/Library/Fonts/Arial.ttf",
    "DejaVuSans.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
)


def _meme_font(size: int) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    for name in _MEME_FONTS:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def _render_meme_png(
    lines: list[str],
    bg: tuple[int, int, int] = (18, 24, 38),
    fg: tuple[int, int, int] = (74, 222, 128),
) -> bytes:
    img = Image.new("RGB", (640, 400), color=bg)
    draw = ImageDraw.Draw(img)
    font = _meme_font(34)
    y = 70
    for line in lines:
        draw.text((40, y), line, fill=fg, font=font)
        y += 68
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _sample_post() -> dict[str, Any]:
    return {
        "postId": "test-post-1",
        "platform": "instagram",
        "author": "@alpha_signals_26",
        "text": "Thoughts? 👀",
        "altText": "May be an image of text.",
        "metadataSummary": "",
        "mediaType": "image",
        "isSponsored": True,
    }


class TestSSRFSafety(unittest.TestCase):
    def setUp(self) -> None:
        media_augment.clear_media_caches()

    def test_allowed_media_url_accepts_instagram_and_facebook_cdn(self) -> None:
        valid_urls = [
            "https://scontent-ber1-1.cdninstagram.com/v/t51.2885-15/12345.jpg?stp=dst-jpg&oh=abc",
            "https://instagram.fber1-1.fna.fbcdn.net/v/t51.2885-15/reel_audio.mp4?efg=123",
            "https://cdninstagram.com/v/asset.png",
            "https://fbcdn.net/v/audio.mp4",
            "https://scontent.cdninstagram.com:443/v/asset.jpg",
        ]
        for url in valid_urls:
            self.assertTrue(media_augment.is_allowed_media_url(url), f"Should allow: {url}")

    def test_allowed_media_url_rejects_ssrf_vectors(self) -> None:
        blocked_urls = [
            # Plain HTTP
            "http://scontent-ber1-1.cdninstagram.com/v/a.jpg",
            "http://instagram.fber1-1.fna.fbcdn.net/v/a.mp4",
            # Cloud metadata & private/loopback IPs
            "https://169.254.169.254/latest/meta-data/",
            "http://169.254.169.254/latest/meta-data/",
            "https://127.0.0.1/admin",
            "https://localhost/admin",
            "https://10.0.0.1/internal",
            "https://172.16.0.5/internal",
            "https://192.168.1.1/router",
            "https://[::1]/internal",
            "https://0.0.0.0/internal",
            # Hostname suffix spoofing & subdomain tricks
            "https://cdninstagram.com.evil.com/v/a.jpg",
            "https://evilcdninstagram.com/v/a.jpg",
            "https://fbcdn.net.attacker.example/v/a.mp4",
            "https://evilfbcdn.net/v/a.mp4",
            "https://evil.com/scontent.cdninstagram.com/a.jpg",
            "https://.cdninstagram.com/a.jpg",
            "https://scontent..cdninstagram.com/a.jpg",
            "https://scontent.cdninstagram.com./a.jpg",
            # Credential / port / scheme / header injection tricks
            "https://scontent.cdninstagram.com@evil.com/a.jpg",
            "https://user:pass@scontent.cdninstagram.com/a.jpg",
            "https://scontent.cdninstagram.com:8443/a.jpg",
            "file:///etc/passwd",
            "ftp://scontent.cdninstagram.com/a.jpg",
            "data:image/png;base64,iVBORw0KGgo=",
            "https://scontent.cdninstagram.com/a.jpg\r\nX-Injected: 1",
            # Non-Instagram domains
            "https://media.licdn.com/dms/image/1.jpg",
            "https://example.com/image.png",
            "",
            "not a url",
        ]
        for url in blocked_urls:
            self.assertFalse(media_augment.is_allowed_media_url(url), f"Should block: {url!r}")

    def test_fetch_cdn_bytes_blocks_disallowed_urls_before_network(self) -> None:
        with mock.patch.object(media_augment._CDN_OPENER, "open") as mock_open:
            for bad_url in (
                "http://scontent.cdninstagram.com/a.jpg",
                "https://169.254.169.254/latest/meta-data",
                "https://127.0.0.1:8787/health",
                "https://cdninstagram.com.evil.com/a.jpg",
            ):
                with self.assertRaises(ValueError):
                    media_augment.fetch_cdn_bytes(bad_url)
            mock_open.assert_not_called()

    def test_no_redirect_handler_blocks_redirect_attacks(self) -> None:
        # Defense-in-depth: _CDN_OPENER must not even install http/file/ftp/data handlers
        handler_names = {type(h).__name__ for h in media_augment._CDN_OPENER.handlers}
        self.assertIn("_NoRedirectHandler", handler_names)
        self.assertIn("HTTPSHandler", handler_names)
        for forbidden in ("HTTPHandler", "FileHandler", "FTPHandler", "DataHandler"):
            self.assertNotIn(forbidden, handler_names)

        # Direct unit check on _NoRedirectHandler.redirect_request
        direct_handler = media_augment._NoRedirectHandler()
        hdrs = email.message.Message()
        hdrs["Location"] = "http://169.254.169.254/latest/meta-data"
        dummy_req = urllib.request.Request("https://scontent.cdninstagram.com/v/a.jpg")
        with self.assertRaisesRegex(ValueError, "Refused HTTP 302 redirect"):
            direct_handler.redirect_request(
                dummy_req, io.BytesIO(b""), 302, "Found", hdrs, "http://169.254.169.254/latest/meta-data"
            )

        # Full end-to-end check through fetch_cdn_bytes -> _CDN_OPENER -> HTTPErrorProcessor -> _NoRedirectHandler
        for code, target in (
            (301, "http://127.0.0.1:8787/health"),
            (302, "http://169.254.169.254/latest/meta-data"),
            (303, "http://10.0.0.1/secret"),
            (307, "https://scontent.cdninstagram.com/next.jpg"),
            (308, "https://evil.com/payload.jpg"),
        ):
            calls: list[str] = []

            def fake_https_open(
                _self: Any,
                req: urllib.request.Request,
                *,
                _code: int = code,
                _target: str = target,
            ) -> Any:
                calls.append(req.full_url)
                headers = email.message.Message()
                headers["Location"] = _target
                resp = urllib.response.addinfourl(io.BytesIO(b""), headers, req.full_url, code=_code)
                resp.msg = "Redirect"
                return resp

            with mock.patch.object(urllib.request.HTTPSHandler, "https_open", fake_https_open):
                with self.assertRaisesRegex(ValueError, f"Refused HTTP {code} redirect"):
                    media_augment.fetch_cdn_bytes("https://scontent-ber1-1.cdninstagram.com/v/redir.jpg")
            # Redirect target must never be requested
            self.assertEqual(calls, ["https://scontent-ber1-1.cdninstagram.com/v/redir.jpg"])

    def test_payload_cap_2mb_and_timeout_bounds(self) -> None:
        self.assertEqual(media_augment.MAX_IMAGE_BYTES, 2 * 1024 * 1024)
        self.assertLessEqual(media_augment.IMAGE_FETCH_TIMEOUT_S, 3.0)
        self.assertLessEqual(media_augment.STT_REQUEST_TIMEOUT_S, 6.0)

        oversized = b"x" * (media_augment.MAX_IMAGE_BYTES + 1)

        class FakeResp:
            status = 200
            headers: dict[str, str] = {}

            def read(self, n: int = -1) -> bytes:
                return oversized[:n] if n >= 0 else oversized

            def __enter__(self) -> "FakeResp":
                return self

            def __exit__(self, *args: Any) -> None:
                return None

        with mock.patch.object(media_augment._CDN_OPENER, "open", return_value=FakeResp()) as m_open:
            with self.assertRaisesRegex(ValueError, "size cap"):
                media_augment.fetch_cdn_bytes(
                    "https://scontent.cdninstagram.com/v/huge.jpg",
                    max_bytes=10 * 1024 * 1024,  # Must still be capped to 2 MiB!
                    timeout_s=30.0,  # Must still be capped to <= 3s!
                )
            _, kwargs = m_open.call_args
            self.assertLessEqual(kwargs["timeout"], 3.0)

    def test_non_loopback_stt_bridge_url_rejected(self) -> None:
        self.assertTrue(media_augment.is_allowed_loopback_url("http://127.0.0.1:8788/transcribe"))
        self.assertTrue(media_augment.is_allowed_loopback_url("http://localhost:8788/transcribe"))

        bad_bridges = [
            "https://evil.com/transcribe",
            "http://169.254.169.254:8788/transcribe",
            "http://10.0.0.5:8788/transcribe",
            "http://192.168.1.50:8788/transcribe",
            "http://0.0.0.0:8788/transcribe",
            "http://127.0.0.1.evil.com:8788/transcribe",
            "http://localhost.evil.com:8788/transcribe",
            "http://127.0.0.1@evil.com:8788/transcribe",
            "file:///etc/passwd",
        ]
        audio_url = "https://scontent-ber1-1.cdninstagram.com/v/reel.mp4?oh=1"

        with mock.patch.object(media_augment._LOOPBACK_OPENER, "open") as mock_open:
            for bad_bridge in bad_bridges:
                self.assertFalse(media_augment.is_allowed_loopback_url(bad_bridge), bad_bridge)
                with mock.patch.dict(os.environ, {"STT_BRIDGE_URL": bad_bridge}):
                    with self.assertRaises(ValueError):
                        media_augment.resolve_stt_bridge_url()
                    with self.assertRaises(ValueError):
                        media_augment.transcribe_audio_url(audio_url)

                    # augment_post_dict safely blocks without raising or calling the network
                    post = _sample_post()
                    aug, trace = media_augment.augment_post_dict(
                        post, audio_url=audio_url, enable_stt=True
                    )
                    self.assertEqual(trace["sttStatus"], "blocked_bridge_url")
                    self.assertEqual(aug["text"], post["text"])
            mock_open.assert_not_called()

    def test_augment_post_dict_blocks_ssrf_media_urls_gracefully(self) -> None:
        post = _sample_post()
        with (
            mock.patch.object(media_augment._CDN_OPENER, "open") as m_cdn,
            mock.patch.object(media_augment._LOOPBACK_OPENER, "open") as m_stt,
        ):
            aug, trace = media_augment.augment_post_dict(
                post,
                image_url="https://169.254.169.254/latest/meta-data",
                audio_url="https://cdninstagram.com.evil.com/v/audio.mp4",
                enable_ocr=True,
                enable_stt=True,
            )
            m_cdn.assert_not_called()
            m_stt.assert_not_called()
        self.assertEqual(trace["ocrStatus"], "blocked_ssrf")
        self.assertEqual(trace["sttStatus"], "blocked_ssrf")
        self.assertEqual(aug, post)


class TestLRUCacheBehavior(unittest.TestCase):
    def setUp(self) -> None:
        media_augment.clear_media_caches()

    def test_ocr_lru_cache_hits_with_stripped_query_string(self) -> None:
        url1 = "https://scontent-ber1-1.cdninstagram.com/v/t51.2885-15/meme_42.png?oh=sig_aaa&oe=111"
        url2 = "https://scontent-fra3-2.cdninstagram.com/v/t51.2885-15/meme_42.png?oh=sig_bbb&oe=222"
        post = _sample_post()

        with (
            mock.patch.object(media_augment, "fetch_cdn_bytes", return_value=b"fake-png") as m_fetch,
            mock.patch.object(
                media_augment, "run_rapid_ocr", return_value=("GUARANTEED 12X CRYPTO BOT", 12.5)
            ) as m_ocr,
        ):
            aug1, trace1 = media_augment.augment_post_dict(post, image_url=url1, enable_ocr=True)
            aug2, trace2 = media_augment.augment_post_dict(post, image_url=url2, enable_ocr=True)

        self.assertEqual(m_fetch.call_count, 1)
        self.assertEqual(m_ocr.call_count, 1)
        self.assertFalse(trace1["ocrCacheHit"])
        self.assertEqual(trace1["ocrStatus"], "ok")
        self.assertTrue(trace2["ocrCacheHit"])
        self.assertEqual(trace2["ocrStatus"], "cache_hit")
        self.assertLess(trace2["ocrMs"], 5.0)
        self.assertIn("[OCR]: GUARANTEED 12X CRYPTO BOT", aug1["altText"])
        self.assertEqual(aug1["altText"], aug2["altText"])

    def test_disallowed_domain_cannot_probe_cached_path(self) -> None:
        good_url = "https://scontent-ber1-1.cdninstagram.com/v/t51/private.png?oh=1"
        evil_url = "https://cdninstagram.com.evil.com/v/t51/private.png?oh=2"
        post = _sample_post()

        with (
            mock.patch.object(media_augment, "fetch_cdn_bytes", return_value=b"fake-png"),
            mock.patch.object(media_augment, "run_rapid_ocr", return_value=("SECRET MEME", 10.0)),
        ):
            media_augment.augment_post_dict(post, image_url=good_url, enable_ocr=True)

        aug_evil, trace_evil = media_augment.augment_post_dict(
            post, image_url=evil_url, enable_ocr=True
        )
        self.assertEqual(trace_evil["ocrStatus"], "blocked_ssrf")
        self.assertFalse(trace_evil["ocrCacheHit"])
        self.assertNotIn("SECRET MEME", aug_evil["altText"])

    def test_lru_eviction_order(self) -> None:
        cache = media_augment._MediaLRUCache(max_size=2)
        cache.put(("ocr", "/a.png"), "A")
        cache.put(("ocr", "/b.png"), "B")
        # Touch /a.png so /b.png becomes least-recently-used
        self.assertEqual(cache.get(("ocr", "/a.png")), (True, "A"))
        cache.put(("ocr", "/c.png"), "C")
        self.assertEqual(len(cache), 2)
        self.assertEqual(cache.get(("ocr", "/b.png")), (False, None))
        self.assertEqual(cache.get(("ocr", "/a.png")), (True, "A"))
        self.assertEqual(cache.get(("ocr", "/c.png")), (True, "C"))


class TestLocalSTTBridgeIntegration(unittest.TestCase):
    def setUp(self) -> None:
        media_augment.clear_media_caches()

    def test_stt_bridge_happy_path_and_lru_cache_hit(self) -> None:
        captured: list[tuple[urllib.request.Request, float]] = []

        class FakeSTTResponse:
            status = 200

            def __init__(self, payload: dict[str, Any]) -> None:
                self._raw = json.dumps(payload).encode("utf-8")

            def read(self, n: int = -1) -> bytes:
                return self._raw[:n] if n >= 0 else self._raw

            def __enter__(self) -> "FakeSTTResponse":
                return self

            def __exit__(self, *args: Any) -> None:
                return None

        def fake_open(req: urllib.request.Request, timeout: float = 0.0) -> FakeSTTResponse:
            captured.append((req, timeout))
            return FakeSTTResponse(
                {
                    "text": "Guaranteed twelve x returns with our crypto bot, DM profit now!",
                    "segments": [{"text": "Guaranteed...", "startS": 0.0, "stopS": 3.2}],
                    "audioSeconds": 8.4,
                    "language": "any",
                    "detectedLanguage": "en",
                    "engine": "whisper-base",
                    "downloadMs": 85,
                    "sttMs": 740,
                    "totalMs": 825,
                }
            )

        post = _sample_post()
        audio1 = "https://scontent-ber1-1.cdninstagram.com/o1/v/reel_99.mp4?oh=token1"
        audio2 = "https://scontent-fra3-2.cdninstagram.com/o1/v/reel_99.mp4?oh=token2"

        with mock.patch.object(media_augment._LOOPBACK_OPENER, "open", side_effect=fake_open):
            aug1, trace1 = media_augment.augment_post_dict(
                post, audio_url=audio1, enable_stt=True, stt_timeout_s=30.0
            )
            aug2, trace2 = media_augment.augment_post_dict(
                post, audio_url=audio2, enable_stt=True, stt_timeout_s=30.0
            )

        self.assertEqual(len(captured), 1)
        req, timeout = captured[0]
        self.assertEqual(req.full_url, "http://127.0.0.1:8788/transcribe")
        self.assertEqual(req.get_method(), "POST")
        self.assertEqual(req.get_header("Content-type"), "application/json")
        self.assertLessEqual(timeout, 6.0)
        body = json.loads((req.data or b"{}").decode("utf-8"))
        self.assertEqual(body["audioUrl"], audio1)
        self.assertEqual(body["maxSeconds"], 15.0)
        self.assertEqual(body["engine"], "local")
        self.assertEqual(body["language"], "any")

        self.assertEqual(trace1["sttStatus"], "ok")
        self.assertFalse(trace1["sttCacheHit"])
        self.assertEqual(trace1["sttEngine"], "whisper-base")
        self.assertIn(
            "[AUDIO]: Guaranteed twelve x returns with our crypto bot, DM profit now!",
            aug1["text"],
        )
        # Input post dict must never be mutated in place
        self.assertEqual(post["text"], "Thoughts? 👀")

        # Second call with rotating query string hits local STT LRU cache in < 5 ms
        self.assertEqual(trace2["sttStatus"], "cache_hit")
        self.assertTrue(trace2["sttCacheHit"])
        self.assertLess(trace2["sttMs"], 5.0)
        self.assertEqual(aug1["text"], aug2["text"])

    def test_stt_bridge_offline_silent_fallback(self) -> None:
        post = _sample_post()
        audio_url = "https://instagram.fber1-1.fna.fbcdn.net/v/offline_reel.mp4?sig=1"

        for exc in (
            urllib.error.URLError(ConnectionRefusedError(10061, "Connection refused")),
            TimeoutError("timed out"),
        ):
            with mock.patch.object(media_augment._LOOPBACK_OPENER, "open", side_effect=exc):
                aug, trace = media_augment.augment_post_dict(
                    post,
                    audio_url=audio_url,
                    enable_stt=True,
                )
            self.assertEqual(trace["sttStatus"], "offline_fallback")
            self.assertEqual(trace["transcript"], "")
            self.assertFalse(trace["sttCacheHit"])
            self.assertEqual(aug["text"], post["text"])
            # Transient offline failures must NOT poison the LRU cache
            self.assertEqual(len(media_augment._STT_CACHE), 0)

    def test_stt_bridge_http_502_graceful_fallback(self) -> None:
        post = _sample_post()
        err = urllib.error.HTTPError(
            url="http://127.0.0.1:8788/transcribe",
            code=502,
            msg="Bad Gateway",
            hdrs=email.message.Message(),
            fp=io.BytesIO(b'{"error": "upstream audio download failed"}'),
        )
        with mock.patch.object(media_augment._LOOPBACK_OPENER, "open", side_effect=err):
            aug, trace = media_augment.augment_post_dict(
                post,
                audio_url="https://scontent-ber1-1.cdninstagram.com/v/bad_audio.mp4?sig=1",
                enable_stt=True,
            )

        self.assertEqual(trace["sttStatus"], "error")
        self.assertEqual(trace["transcript"], "")
        self.assertEqual(aug["text"], post["text"])
        self.assertEqual(len(media_augment._STT_CACHE), 0)


@unittest.skipUnless(
    importlib.util.find_spec("rapidocr_onnxruntime") is not None,
    "rapidocr_onnxruntime optional dependency not installed in this venv",
)
class TestRealRapidOCRMemeExtraction(unittest.TestCase):
    def setUp(self) -> None:
        media_augment.clear_media_caches()

    def assertReadsCryptoBot(self, text: str) -> None:
        """RapidOCR may split or reorder text boxes depending on the font, so check the words."""
        for word in ("GUARANTEED", "12X", "CRYPTO BOT"):
            self.assertIn(word, text.upper())

    def test_pillow_meme_rapidocr_extracts_crypto_bot_in_process(self) -> None:
        meme_png = _render_meme_png(
            [
                "GUARANTEED 12X CRYPTO BOT",
                "TURN 200 EUR INTO 4000 EUR",
                "DM PROFIT - 3 SPOTS LEFT",
            ]
        )

        # Cold/warm in-process RapidOCR check
        text_cold, cold_ms = media_augment.run_rapid_ocr(meme_png)
        self.assertReadsCryptoBot(text_cold)
        self.assertGreater(cold_ms, 0.0)

        # Warm call through full augment_post_dict -> fetch_cdn_bytes -> RapidOCR -> LRU cache
        post = _sample_post()
        img_url_1 = "https://scontent-ber1-1.cdninstagram.com/v/t51/crypto_meme.png?oh=first"
        img_url_2 = "https://scontent-fra3-2.cdninstagram.com/v/t51/crypto_meme.png?oh=second"

        with mock.patch.object(media_augment, "fetch_cdn_bytes", return_value=meme_png) as m_fetch:
            aug_warm, trace_warm = media_augment.augment_post_dict(
                post, image_url=img_url_1, enable_ocr=True, enable_stt=False
            )
            aug_cached, trace_cached = media_augment.augment_post_dict(
                post, image_url=img_url_2, enable_ocr=True, enable_stt=False
            )

        self.assertEqual(m_fetch.call_count, 1)
        self.assertEqual(trace_warm["ocrStatus"], "ok")
        self.assertFalse(trace_warm["ocrCacheHit"])
        self.assertReadsCryptoBot(trace_warm["ocrText"])
        self.assertIn("[OCR]:", aug_warm["altText"])
        self.assertReadsCryptoBot(aug_warm["altText"])

        # Re-scroll hits LRU cache in ~0 ms
        self.assertEqual(trace_cached["ocrStatus"], "cache_hit")
        self.assertTrue(trace_cached["ocrCacheHit"])
        self.assertLess(trace_cached["ocrMs"], 5.0)
        self.assertEqual(aug_cached["altText"], aug_warm["altText"])

        # Confirm zero raw pixels or binary blobs ever enter the SLM post dict or prompt
        for val in aug_warm.values():
            self.assertNotIsInstance(val, (bytes, bytearray))
        prompt_text = format_post_prompt(aug_warm)
        self.assertReadsCryptoBot(prompt_text)
        self.assertNotIn("imageBytes", prompt_text)

        # Confirm OCR augmentation surfaces scam_fomo signal from a neutral-caption meme
        base_perception, _ = regex_baseline(post)
        aug_perception, _ = regex_baseline(aug_warm)
        self.assertEqual(base_perception["flag"], "benign")
        self.assertEqual(aug_perception["flag"], "scam_fomo")


class TestGracefulNoOp(unittest.TestCase):
    def setUp(self) -> None:
        media_augment.clear_media_caches()

    def test_disabled_flags_are_sub_millisecond_noop(self) -> None:
        post = _sample_post()
        with (
            mock.patch.dict(os.environ, {"ENABLE_OCR": "1", "ENABLE_STT": "1"}),
            mock.patch.object(media_augment, "fetch_cdn_bytes") as m_fetch,
            mock.patch.object(media_augment, "run_rapid_ocr") as m_ocr,
            mock.patch.object(media_augment._LOOPBACK_OPENER, "open") as m_stt,
        ):
            t0 = time.perf_counter()
            aug, trace = media_augment.augment_post_dict(
                post,
                image_url="https://scontent-ber1-1.cdninstagram.com/v/meme.png?oh=1",
                audio_url="https://scontent-ber1-1.cdninstagram.com/v/reel.mp4?oh=1",
                enable_ocr=False,
                enable_stt=False,
            )
            elapsed_ms = (time.perf_counter() - t0) * 1000.0

        m_fetch.assert_not_called()
        m_ocr.assert_not_called()
        m_stt.assert_not_called()
        self.assertEqual(aug, post)
        self.assertIsNot(aug, post)
        self.assertEqual(trace["ocrStatus"], "disabled")
        self.assertEqual(trace["sttStatus"], "disabled")
        self.assertFalse(trace["ocrEnabled"])
        self.assertFalse(trace["sttEnabled"])
        self.assertLess(elapsed_ms, 1.0, f"No-op took {elapsed_ms:.3f} ms (expected < 1 ms)")


if __name__ == "__main__":
    unittest.main()
