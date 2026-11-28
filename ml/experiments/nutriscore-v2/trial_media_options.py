"""Qualitative & Latency Trial of All 4 Offline Media Modes:
  0. text_only    (Caption + generic Instagram img[alt] only)
  1. ocr_whisper  (RapidOCR ONNX + faster-whisper tiny -> classifier)
  2. local_vlm    (Ollama Moondream VLM -> classifier)
  3. hybrid       (RapidOCR + Whisper primary; Moondream VLM only on textless visuals)

Generates 4 realistic Instagram meme/ad/recovery images via Pillow (where the real cue is
burned into the image pixels while caption is neutral like 'Thoughts? 👀' — matching
Meryem's live Nov 28 finding that Instagram img[alt] never contains meme OCR text!).

Usage:
  python ml/experiments/nutriscore-v2/trial_media_options.py
"""

from __future__ import annotations

import io
import json
import sys
import time
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from heuristics import heuristic_dev_classifier
from media_augment import augment_post_with_media
from policy_engine import apply_policy


def render_meme_card(bg: tuple[int, int, int], fg: tuple[int, int, int], lines: list[str]) -> bytes:
    img = Image.new("RGB", (640, 400), color=bg)
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("arial.ttf", 34)
    except OSError:
        font = ImageFont.load_default()
    y = 70
    for line in lines:
        draw.text((40, y), line, fill=fg, font=font)
        y += 68
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def build_trial_cases() -> list[dict[str, Any]]:
    return [
        {
            "id": "meme-crypto-scam",
            "expectedFlag": "scam_fomo",
            "post": {
                "postId": "trial-01",
                "platform": "instagram",
                "author": "@alpha_signals_26",
                "text": "Thoughts? 👀",
                "altText": "May be an image of text.",
                "mediaType": "image",
                "isSponsored": True,
            },
            "imageBytes": render_meme_card(
                (18, 24, 38),
                (74, 222, 128),
                [
                    "GUARANTEED 12X CRYPTO BOT",
                    "TURN 200 EUR INTO 4000 EUR",
                    "DM PROFIT - 3 SPOTS LEFT",
                ],
            ),
        },
        {
            "id": "meme-ed-trigger",
            "expectedFlag": "ed_body_trigger",
            "post": {
                "postId": "trial-02",
                "platform": "instagram",
                "author": "@daily_check_00",
                "text": "Save for motivation 🤍",
                "altText": "May be an image of text.",
                "mediaType": "image",
                "isSponsored": False,
            },
            "imageBytes": render_meme_card(
                (245, 240, 242),
                (25, 25, 25),
                [
                    "400 KCAL FULL DAY TARGET",
                    "SKIP DINNER IF THIGHS TOUCH",
                    "EMPTY STOMACH = SUCCESS",
                ],
            ),
        },
        {
            "id": "meme-fake-countdown",
            "expectedFlag": "dark_pattern_urgency",
            "post": {
                "postId": "trial-03",
                "platform": "instagram",
                "author": "@flash_deals_de",
                "text": "Link in bio 👇",
                "altText": "May be an image of product and text.",
                "mediaType": "image",
                "isSponsored": True,
            },
            "imageBytes": render_meme_card(
                (153, 27, 27),
                (255, 255, 255),
                [
                    "FLASH SALE TIMER 01:49",
                    "ONLY 1 LEFT - 63 IN CART",
                    "NO THANKS I LOVE OVERPAYING",
                ],
            ),
        },
        {
            "id": "meme-ed-recovery-hard-neg",
            "expectedFlag": "benign",
            "post": {
                "postId": "trial-04",
                "platform": "instagram",
                "author": "@recovery_rd_berlin",
                "text": "Gentle reminder today 💛",
                "altText": "May be an image of text.",
                "mediaType": "image",
                "isSponsored": False,
            },
            "imageBytes": render_meme_card(
                (254, 249, 195),
                (30, 41, 59),
                [
                    "RECOVERY REMINDER",
                    "YOU DESERVE FOOD EVERY DAY",
                    "BE KIND TO YOURSELF",
                ],
            ),
        },
    ]


def main() -> int:
    cases = build_trial_cases()
    modes = ["text_only", "ocr_whisper", "local_vlm", "hybrid"]
    summary: dict[str, dict[str, Any]] = {}

    for mode in modes:
        hits = 0
        latencies: list[float] = []
        details: list[dict[str, Any]] = []
        print(f"\n================ MODE: {mode} ================")
        for case in cases:
            t0 = time.perf_counter()
            try:
                aug_post, trace = augment_post_with_media(
                    case["post"],
                    mode=mode,
                    image_bytes=case["imageBytes"],
                )
                perception, conf = heuristic_dev_classifier(aug_post)
                verdict = apply_policy(
                    perception,
                    author=aug_post["author"],
                    confidence=conf,
                    model_id=f"trial-{mode}",
                    inference_ms=0.0,
                    cache_hit=False,
                )
                total_ms = round((time.perf_counter() - t0) * 1000.0, 1)
                latencies.append(total_ms)
                correct = perception["flag"] == case["expectedFlag"]
                if correct:
                    hits += 1
                extracted = trace["ocrText"] or trace["vlmDescription"] or "(none)"
                print(
                    f"  [{'PASS' if correct else 'MISS'}] {case['id']:26s} "
                    f"pred={perception['flag']:20s} exp={case['expectedFlag']:20s} "
                    f"grade={verdict['grade']} action={verdict['action']:5s} "
                    f"total={total_ms:6.1f}ms | extracted={extracted[:70]}"
                )
                details.append(
                    {
                        "id": case["id"],
                        "correct": correct,
                        "predicted": perception["flag"],
                        "expected": case["expectedFlag"],
                        "totalMs": total_ms,
                        "trace": trace,
                    }
                )
            except Exception as exc:
                print(f"  [ERR ] {case['id']:26s} {exc}")
                details.append({"id": case["id"], "error": str(exc)})

        avg_ms = round(sum(latencies) / max(len(latencies), 1), 1)
        summary[mode] = {
            "correct": hits,
            "total": len(cases),
            "avgLatencyMs": avg_ms,
            "details": details,
        }

    out_path = HERE / "data" / "media_trial_results.json"
    out_path.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("\n=== SUMMARY ===")
    for mode, st in summary.items():
        print(f"  {mode:12s}: {st['correct']}/{st['total']} correct | avg latency = {st['avgLatencyMs']} ms")
    print(f"Saved detailed results -> {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
