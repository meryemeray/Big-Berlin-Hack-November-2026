"""POST /classify/frame: Reel frames the browser extension grabs while a video plays.

Covers the image checks (size, pixel and format caps), the endpoint's answers (no OCR installed,
no readable text, followed accounts, a scam frame), keeping frames out of the anonymous stats,
the content-hash OCR cache, and a real in-process RapidOCR run when it is installed.
"""

from __future__ import annotations

import base64
import importlib.util
import io
import os
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any
from unittest import mock

from PIL import Image, ImageDraw, ImageFont

ML_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML_DIR))
sys.path.insert(0, str(ML_DIR.parents[1]))

# Never touch the user's real files while importing the bridge.
_TMP = tempfile.TemporaryDirectory()
os.environ["NUTRIGUARD_DIET_PATH"] = str(Path(_TMP.name) / "active_diet.json")
os.environ["NUTRIGUARD_DESKTOP_LOCK_PATH"] = str(Path(_TMP.name) / "desktop-lock.json")

from fastapi.testclient import TestClient  # noqa: E402

import media_augment  # noqa: E402
import serve_local  # noqa: E402
from diet_store import DietStore  # noqa: E402
from serve_local import app, state  # noqa: E402

HAS_RAPIDOCR = importlib.util.find_spec("rapidocr_onnxruntime") is not None
# Caught by the heuristic-dev model the tests run on (no Ollama needed).
SCAM_TEXT = "GUARANTEED PROFIT WITH MY CRYPTO ARBITRAGE BOT DM ME"
FONT_CANDIDATES = (
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/Library/Fonts/Arial.ttf",
    "C:/Windows/Fonts/arial.ttf",
)


def _font(size: int) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    for path in FONT_CANDIDATES:
        if Path(path).is_file():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def frame_jpeg(lines: list[str] | None = None, size: tuple[int, int] = (432, 768)) -> bytes:
    """A 9:16 Reel frame like the extension sends: dark background, optional burned-in text."""
    img = Image.new("RGB", size, color=(24, 28, 40))
    if lines:
        draw = ImageDraw.Draw(img)
        font = _font(30)
        y = 260
        for line in lines:
            draw.text((24, y), line, fill=(250, 250, 250), font=font)
            y += 52
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=80)
    return buf.getvalue()


def data_url(raw: bytes, mime: str = "image/jpeg") -> str:
    return f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}"


def frame_request(image: str, **post: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "platform": "instagram",
        "kind": "reel",
        "author": "@someone",
        "caption": "new reel",
        "altText": [],
        "frame": {"timeSec": 15.0, "image": image},
    }
    body.update(post)
    return body


class FrameImageDecodingTests(unittest.TestCase):
    def test_accepts_data_url_and_bare_base64(self) -> None:
        raw = frame_jpeg()
        self.assertEqual(media_augment.decode_frame_image(data_url(raw)), raw)
        self.assertEqual(media_augment.decode_frame_image(base64.b64encode(raw).decode()), raw)

    def test_rejects_garbage(self) -> None:
        for bad in ("", "   ", "not base64 at all!!", data_url(b"plain text, not an image")):
            with self.subTest(bad=bad[:20]):
                with self.assertRaises(media_augment.FrameImageError):
                    media_augment.decode_frame_image(bad)

    def test_rejects_other_formats(self) -> None:
        buf = io.BytesIO()
        Image.new("RGB", (32, 32)).save(buf, format="GIF")
        with self.assertRaises(media_augment.FrameImageError):
            media_augment.decode_frame_image(data_url(buf.getvalue(), "image/gif"))

    def test_rejects_too_many_pixels_even_when_small_on_disk(self) -> None:
        buf = io.BytesIO()
        Image.new("L", (2100, 2100)).save(buf, format="PNG", optimize=True)
        self.assertLess(len(buf.getvalue()), media_augment.MAX_FRAME_BYTES)
        with self.assertRaises(media_augment.FrameImageError):
            media_augment.decode_frame_image(data_url(buf.getvalue(), "image/png"))

    def test_rejects_oversized_payload(self) -> None:
        huge = base64.b64encode(b"\xff" * (media_augment.MAX_FRAME_BYTES + 10)).decode()
        with self.assertRaises(media_augment.FrameImageError):
            media_augment.decode_frame_image(huge)

    def test_frame_ocr_is_cached_by_content(self) -> None:
        media_augment.clear_media_caches()
        raw = frame_jpeg()
        with mock.patch.object(media_augment, "run_rapid_ocr", return_value=("HELLO", 5.0)) as ocr:
            first = media_augment.ocr_frame_bytes(raw)
            second = media_augment.ocr_frame_bytes(raw)
        self.assertEqual(ocr.call_count, 1)
        self.assertEqual((first[0], first[2]), ("HELLO", False))
        self.assertEqual((second[0], second[2]), ("HELLO", True))

    def test_append_ocr_text_adds_marker_once(self) -> None:
        post = {"altText": "May be an image of a person"}
        once = media_augment.append_ocr_text(post, "ONLY 3 LEFT")
        twice = media_augment.append_ocr_text(once, "ONLY 3 LEFT")
        self.assertEqual(once["altText"], "May be an image of a person | [OCR]: ONLY 3 LEFT")
        self.assertEqual(twice["altText"], once["altText"])
        self.assertEqual(post["altText"], "May be an image of a person")
        self.assertEqual(media_augment.append_ocr_text(post, ""), post)


class FrameEndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self._orig_diet_store = state.diet_store
        state.diet_store = DietStore(path=Path(self._tmp.name) / "active_diet.json")
        state.active_model = "heuristic-dev"
        state.cache.clear()
        state.live_log.clear()
        media_augment.clear_media_caches()
        self.client = TestClient(app)
        self.ocr_on = mock.patch.object(serve_local, "frame_ocr_available", return_value=True)
        self.ocr_on.start()

    def tearDown(self) -> None:
        self.ocr_on.stop()
        state.diet_store = self._orig_diet_store
        self._tmp.cleanup()

    def post_frame(self, ocr_text: str, **post: Any) -> tuple[Any, mock.MagicMock]:
        with mock.patch.object(
            serve_local, "ocr_frame_bytes", return_value=(ocr_text, 12.0, False)
        ) as ocr:
            res = self.client.post("/classify/frame", json=frame_request(data_url(frame_jpeg()), **post))
        return res, ocr

    def test_health_says_whether_frames_can_be_read(self) -> None:
        self.assertTrue(self.client.get("/health").json()["frameAnalysis"])
        with mock.patch.object(serve_local, "frame_ocr_available", return_value=False):
            self.assertFalse(self.client.get("/health").json()["frameAnalysis"])

    def test_503_without_local_ocr(self) -> None:
        with mock.patch.object(serve_local, "frame_ocr_available", return_value=False):
            res = self.client.post("/classify/frame", json=frame_request(data_url(frame_jpeg())))
        self.assertEqual(res.status_code, 503)

    def test_frame_without_text_keeps_the_post_verdict(self) -> None:
        res, ocr = self.post_frame("  a ")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertIsNone(body["verdict"])
        self.assertEqual(body["frame"]["status"], "no_text")
        self.assertEqual(body["frame"]["timeSec"], 15.0)
        self.assertEqual(ocr.call_count, 1)
        self.assertEqual(len(state.live_log), 0)

    def test_scam_text_in_a_frame_flags_the_post(self) -> None:
        res, _ = self.post_frame(SCAM_TEXT)
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["frame"]["status"], "ok")
        self.assertEqual(body["frame"]["ocrChars"], len(SCAM_TEXT))
        self.assertNotEqual(body["action"], "allow")
        self.assertIn("scam_fomo", body["flags"])
        # Frames show up in the local live log, marked, but never in the anonymous stats.
        self.assertEqual(state.live_log[-1]["source"], "frame")
        self.assertIn("[OCR]: GUARANTEED", state.live_log[-1]["altPreview"])

    def test_frames_are_not_counted_in_anonymous_stats(self) -> None:
        with mock.patch.object(state.analytics, "record_classification") as record:
            self.post_frame(SCAM_TEXT)
            self.client.post("/classify", json={"platform": "instagram", "caption": "Morning walk"})
        self.assertEqual(record.call_count, 1)

    def test_followed_accounts_skip_frames_without_ocr(self) -> None:
        res, ocr = self.post_frame(SCAM_TEXT, isFollowing=True)
        body = res.json()
        self.assertIsNone(body["verdict"])
        self.assertEqual(body["frame"]["status"], "followed_fastpath")
        self.assertEqual(ocr.call_count, 0)

    def test_followed_accounts_still_hit_the_users_own_topics(self) -> None:
        state.diet_store.update({"customTopics": [{"term": "crypto", "action": "blur"}]})
        res, ocr = self.post_frame("best crypto signals today", isFollowing=True)
        body = res.json()
        self.assertEqual(ocr.call_count, 1)
        self.assertEqual(body["action"], "blur")
        self.assertEqual(body["topic"], "crypto")

    def test_rejects_bad_images_and_requests(self) -> None:
        bad_image = self.client.post("/classify/frame", json=frame_request(data_url(b"nope, text")))
        self.assertEqual(bad_image.status_code, 422)
        no_frame = self.client.post("/classify/frame", json={"platform": "instagram", "caption": "x"})
        self.assertEqual(no_frame.status_code, 422)
        bad_time = frame_request(data_url(frame_jpeg()))
        bad_time["frame"]["timeSec"] = -1
        self.assertEqual(self.client.post("/classify/frame", json=bad_time).status_code, 422)

    def test_keeps_the_bridge_privacy_guards(self) -> None:
        body = frame_request(data_url(frame_jpeg()))
        foreign_host = self.client.post("/classify/frame", json=body, headers={"Host": "evil.example"})
        self.assertEqual(foreign_host.status_code, 403)
        not_json = self.client.post(
            "/classify/frame", content=b"x", headers={"Content-Type": "text/plain"}
        )
        self.assertEqual(not_json.status_code, 415)
        preflight = self.client.options(
            "/classify/frame",
            headers={
                "Origin": "https://www.instagram.com",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
            },
        )
        self.assertNotIn("access-control-allow-origin", preflight.headers)


@unittest.skipUnless(HAS_RAPIDOCR, "rapidocr_onnxruntime not installed")
class RealFrameOcrTests(unittest.TestCase):
    """End to end in-process: rendered frame -> RapidOCR -> heuristic model -> policy."""

    def setUp(self) -> None:
        state.active_model = "heuristic-dev"
        state.cache.clear()
        media_augment.clear_media_caches()
        self.client = TestClient(app)

    def test_burned_in_scam_text_is_read_and_flagged(self) -> None:
        image = data_url(frame_jpeg(["GUARANTEED PROFIT", "CRYPTO ARBITRAGE BOT", "DM ME NOW"]))
        with mock.patch.object(serve_local, "frame_ocr_available", return_value=True):
            res = self.client.post("/classify/frame", json=frame_request(image))
        body = res.json()
        self.assertEqual(res.status_code, 200, body)
        self.assertEqual(body["frame"]["status"], "ok")
        self.assertIn("ARBITRAGE", state.live_log[-1]["altPreview"].upper())
        self.assertIn("scam_fomo", body["flags"])
        self.assertNotEqual(body["action"], "allow")

    def test_plain_frame_has_no_text(self) -> None:
        with mock.patch.object(serve_local, "frame_ocr_available", return_value=True):
            res = self.client.post("/classify/frame", json=frame_request(data_url(frame_jpeg())))
        self.assertEqual(res.json()["frame"]["status"], "no_text")


if __name__ == "__main__":
    unittest.main()
