# Speech-to-text for Reels and video ads

Turns the spoken words in Instagram Reels and video ads into text, so the classifier /
LLM agent can decide on what is *said* in a video, not just what is written in the caption.

- **Default: local Whisper** ([faster-whisper](https://github.com/SYSTRAN/faster-whisper),
  `base` model, int8 on the CPU). **Offline**: the audio never leaves the laptop.
- **Optional: [Gradium](https://docs.gradium.ai/guides/speech-to-text)** cloud speech-to-text,
  only when `GRADIUM_API_KEY` is set and a request asks for it. The audio is sent to Gradium.

Input is the `audioUrl` that the Instagram preload tap provides for every video
(`extension/adapters/instagram-preload`, branch `feat/instagram-adapter`): Instagram's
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

### Calling it from the extension

Call it from the **background service worker**, with `http://127.0.0.1:8788/*` in
`host_permissions`:

```ts
const res = await fetch('http://127.0.0.1:8788/transcribe', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ audioUrl: media.audioUrl }),
});
const { text } = await res.json(); // add as `transcript` to the post before classifying
```

Skip items where `media.hasAudio === false`.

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
5. Known Whisper inventions on music ("Thank you.", "Music", "Untertitel im Auftrag des ZDF")
   are filtered out (`is_hallucination` in `stt.py`). A real, very short "Thank you." can be
   dropped too.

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
