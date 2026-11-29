"""Try the whole chain on real feed videos: audio → transcript → classifier verdict.

    .venv/bin/python try_feed.py posts.json [--language de] [--limit 10]

posts.json comes from feed-snippet.js (paste it into the DevTools console on instagram.com).
Needs serve.py running (port 8788). The classifier bridge
(ml/experiments/nutriscore-v2/serve_local.py, port 8787) is optional: when it runs, each video
is classified twice, from the caption alone and from caption + transcript, so you can see
what the transcript changes.

Videos are processed one after another in feed order, like the extension should.
"""

from __future__ import annotations

import argparse
import http.client
import json
import sys
import time
import urllib.parse
from pathlib import Path

STT_URL = "http://127.0.0.1:8788"
BRIDGE_URL = "http://127.0.0.1:8787"
LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost"})


def call(url: str, payload: dict | None = None, timeout: float = 30) -> tuple[int, dict]:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "http" or parsed.hostname not in LOOPBACK_HOSTS:
        raise ValueError(f"try_feed only talks to local loopback services, got: {url!r}")
    port = parsed.port or 80
    path = parsed.path or "/"
    if parsed.query:
        path = f"{path}?{parsed.query}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    method = "POST" if data is not None else "GET"
    headers = {"Content-Type": "application/json"} if data is not None else {}
    conn = http.client.HTTPConnection(parsed.hostname, port, timeout=timeout)
    try:
        conn.request(method, path, body=data, headers=headers)
        response = conn.getresponse()
        raw = response.read()
        try:
            return response.status, json.loads(raw)
        except ValueError:
            return response.status, {"error": response.reason}
    finally:
        conn.close()


def is_up(base_url: str) -> bool:
    try:
        return call(f"{base_url}/health", timeout=2)[0] == 200
    except OSError:
        return False


def verdict_line(result: dict) -> str:
    flags = ",".join(result.get("flags") or []) or "none"
    return f"{result.get('grade', '?')} {result.get('action', '?')} (flags: {flags})"


def classify(post: dict, transcript: str) -> str:
    caption = post.get("caption", "")
    text = f"{caption}\n\nSpoken in the video: {transcript}".strip() if transcript else caption
    status, result = call(
        f"{BRIDGE_URL}/classify",
        {
            "postId": post.get("code", ""),
            "platform": "instagram",
            "author": post.get("author") or "unknown",
            "text": text,
            "mediaType": "video",
        },
    )
    return verdict_line(result) if status == 200 else f"error {status}: {result.get('detail') or result}"


def short(text: str, limit: int = 100) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("posts", help="JSON file from feed-snippet.js, or - for stdin")
    parser.add_argument("--language", default="any", help='"any" (default) or a code like de, en')
    parser.add_argument("--limit", type=int, default=10, help="how many videos to try (default 10)")
    args = parser.parse_args()

    if args.posts != "-" and not Path(args.posts).is_file():
        print(
            f"{args.posts} doesn't exist yet. To make it:\n"
            "  1. Open instagram.com, then DevTools → Console (type `allow pasting` if asked).\n"
            "  2. Paste feed-snippet.js, press Enter, and scroll the feed a bit.\n"
            "  3. Run  copy(nutriguardPosts())  and paste the clipboard into "
            f"{Path(args.posts).resolve()}"
        )
        return 1
    with (sys.stdin if args.posts == "-" else open(args.posts, encoding="utf-8")) as file:
        posts = json.load(file)[: args.limit]
    if not is_up(STT_URL):
        print(f"Speech-to-text isn't running on {STT_URL}. Start it with: .venv/bin/python serve.py")
        return 1
    bridge = is_up(BRIDGE_URL)
    if not bridge:
        print(f"Classifier bridge not running on {BRIDGE_URL}: showing transcripts only.\n")

    started = time.perf_counter()
    for number, post in enumerate(posts, 1):
        print(f"[{number}/{len(posts)}] {post.get('code', '?')}  caption: {short(post.get('caption', '')) or '(none)'}")
        status, result = call(f"{STT_URL}/transcribe", {"audioUrl": post.get("audioUrl", ""), "language": args.language})
        if status != 200:
            print(f"    transcript: failed ({status}: {result.get('error')})\n")
            continue
        transcript = result.get("text", "")
        timing = "cached" if result.get("cached") else f"{result.get('totalMs', 0) / 1000:.1f} s"
        spoken = f'"{short(transcript, 160)}"' if transcript else "(no speech)"
        print(f"    transcript: {spoken}  [{timing}, {result.get('detectedLanguage') or args.language}]")
        if bridge:
            print(f"    caption only:       {classify(post, '')}")
            if transcript:
                print(f"    with transcript:    {classify(post, transcript)}")
        print()
    print(f"Done: {len(posts)} videos in {time.perf_counter() - started:.1f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
