# Speech-to-text for Reels and video ads

Turns the spoken words in Instagram Reels and video ads into text, so the classifier /
LLM agent can decide on what is *said* in a video, not just what is written in the caption.

- **Default: local Whisper** ([faster-whisper](https://github.com/SYSTRAN/faster-whisper),
  `base` model, int8 on the CPU). **Offline**: the audio never leaves the laptop.
- **Optional: [Gradium](https://docs.gradium.ai/guides/speech-to-text)** cloud speech-to-text,
  only when `GRADIUM_API_KEY` is set and a request asks for it. The audio is sent to Gradium.

Input is the `audioUrl` that the Instagram preload tap provides for every video
(`browser-extension/src/adapters/instagram-preload`): Instagram's
audio-only track, AAC in MP4. It's decoded locally with PyAV (no `ffmpeg` install needed).

## Setup

```bash
cd ml/speech-to-text
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env    # optional: change the model, or add a Gradium key
```

The Whisper model (`base`, 141 MB) downloads on first start to `~/.cache/huggingface`.

## Use

**Local endpoint for the extension:**

```bash
.venv/bin/python serve.py        # http://127.0.0.1:8788, loads Whisper and warms it up
```

```http
POST /transcribe
Content-Type: application/json

{"audioUrl": "https://…cdninstagram.com/…mp4?…", "language": "any", "maxSeconds": 15}
```

```json
{
  "text": "Wir wissen, wenn ich beruflich viel unterwegs …",
  "segments": [{ "text": "…", "startS": 0.0, "stopS": 4.2 }],
  "audioSeconds": 13.46,
  "language": "any",
  "detectedLanguage": "de",
  "engine": "whisper-base",
  "downloadMs": 90,
  "sttMs": 900,
  "totalMs": 1000
}
```

- `language`: `"any"` (auto-detect) or a code like `"de"`, `"en"`, `"tr"`. Passing it when
  you can guess it from the caption saves ~0.3 s.
- `engine` (optional): `"local"` or `"gradium"`. Gradium only takes `en`, `fr`, `de`, `es`,
  `pt` or `any`.
- `text` is empty when there's no speech (music, silence).
- Errors: `400` bad input or engine not configured, `403` wrong `Host`, `415` not JSON,
  `502` download or transcription failed (`{"error": "…"}`).
- `GET /health` shows the default and available engines.
- Repeated requests for the same file come from a cache (`"cached": true`), so posts
  Instagram rebuilds cost nothing.

**From the command line** (an Instagram audio URL or any local audio/video file):

```bash
.venv/bin/python stt.py "<audioUrl>" --language de
.venv/bin/python stt.py clip.mp4 --engine gradium
```

### How the extension uses it

The extension's background script (`browser-extension/src/entrypoints/background.ts`) calls
`/transcribe` for every preloaded video that has sound, before classifying it. The spoken
words are added to the caption it sends to the classifier bridge, as
`Spoken in the video: …`. If this service isn't running, videos are classified from their
caption alone.

## Try it on your own feed

This runs real videos from your feed through the whole chain (audio → transcript →
classifier verdict) directly from the command line without loading the extension (useful
for standalone CLI evaluation). Three terminals:

**1. Speech-to-text** (this folder):

```bash
.venv/bin/python serve.py
```

**2. Classifier bridge** (optional; without it you only see transcripts):

```bash
cd ml/experiments/nutriscore-v2
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python serve_local.py
```

On Python 3.14 the pinned `pydantic` doesn't build. Use
`.venv/bin/pip install fastapi uvicorn pydantic httpx PyYAML` instead.

**3. Collect videos from your feed:**

1. Open instagram.com (home feed or `/reels/`) and open DevTools → Console. The first time,
   the browser asks you to type `allow pasting`.
2. Paste [`feed-snippet.js`](feed-snippet.js) and press Enter. It reads the videos already on
   the page and picks up new ones while you scroll. It only reads; nothing is sent anywhere.
3. Scroll a bit, then run `copy(nutriguardPosts())` and paste the clipboard into
   `posts.json` in this folder. That file is git-ignored because it holds your feed.

Then:

```bash
.venv/bin/python try_feed.py posts.json
```

Each video is classified twice, from the caption alone and from caption + transcript:

```text
[2/8] Dxxxxxxxxxx  caption: was ist eure meinung dazu?
    transcript: "Ich wollte ganz kurz mit euch über ein Thema reden, …"  [1.6 s, de]
    caption only:       A allow (flags: none)
    with transcript:    A allow (flags: none)
```

Most feed videos are harmless, so expect mostly `A allow`. The classifier only changes its
verdict when someone says something it flags, e.g. "guaranteed returns, DM me now" turns
`A allow` into `E skip (scam_fomo)`. The audio links expire after a few days, so collect
fresh ones for each session.

## Keeping it fast for the user

Measured on this team laptop (i7-1165G7, 4 cores, no NVIDIA GPU), Nov 28, 2026, on three
clips from a live feed (one German video ad with speech, two music-only Reels):

| Engine | Ad with speech (13.5 s) | Music Reels | RAM | Transcript quality |
|---|---|---|---|---|
| Gradium (cloud) | 5.4 s | 4.3–5.8 s | — | Best |
| Whisper tiny | 0.5 s | 0.3–1.0 s, sometimes invents "Thank you." | 334 MB | Weak |
| **Whisper base** (default) | **0.7–1.1 s** | 0.5–2.2 s | **518 MB** | Good: a few wrong words, meaning intact |
| Whisper small | 2.8 s | 1.2–5 s | 1.25 GB | Similar to base |

Only one clip had speech, so check a few talking Reels before relying on these numbers.

**Don't split a clip into parts to run them in parallel.** Whisper always processes 30-second
windows, and one transcription already uses all CPU cores. Measured: whole clip 0.68 s,
3 parts in parallel 0.97 s, and words got cut at the joins.

What does help:

1. **Start as soon as the preload tap delivers a video.** Posts arrive 1–11 s before they're
   shown, and a transcript takes ~1 s, so most are ready before the user gets there.
2. **Go in feed order, 2–3 at a time**, and drop videos the user already scrolled past.
   Running different videos in parallel helped a little (3 clips: 1.24 s → 1.04 s).
3. **Decide from the caption right away**, and let the transcript upgrade the decision.
4. **Music is skipped fast**: Whisper's built-in speech detector (VAD) is on.
5. **One pass per clip.** Whisper normally retries up to 5 more times when it isn't sure,
   which only helps on audio it can't read anyway. On a chanting Reel that took 13 s; with
   retries off it takes 2 s. On 8 feed videos the total went from 19 s to 8 s, with the same
   transcripts for the speech clips.
6. Known Whisper inventions on music ("Thank you.", "Music", "Untertitel im Auftrag des ZDF")
   and repetition loops ("OOOO…") are filtered out (`is_hallucination` in `stt.py`). A real,
   very short "Thank you." can be dropped too.

## Good to know

- **RAM:** base peaks at ~0.5 GB. Leave room for the Distil classifier next to it; `small`
  (1.25 GB) is likely too much on this laptop.
- **Gradium** (optional): fits the "Best use of voice with Gradium" side challenge, but sends
  feed audio to the cloud. A better fit for the privacy story is using Gradium only for the
  user's *own* voice (e.g. speaking diet rules, or reading out why a post was blocked).
  Cost: 3 credits per second of audio.
- faster-whisper's own audio loader doesn't work with PyAV 19; this code decodes the audio
  itself and passes samples to Whisper, so that doesn't matter here.
- **Security:**
  - Only `https` links on `*.cdninstagram.com` / `*.fbcdn.net` are downloaded, redirects
    included, so the service can't be used to reach other addresses.
  - It listens on `127.0.0.1` only and rejects foreign `Host` headers (DNS rebinding).
  - It requires `Content-Type: application/json`, so web pages can't trigger it through the
    browser.
  - The Gradium key is read from `.env` (git-ignored) and never logged.

## Tests

No network or API key needed. The local Whisper tests run only once the `base` model is
downloaded.

```bash
.venv/bin/python -m unittest -v test_stt.py
```
