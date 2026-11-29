# Sift Web — Landing Page & Download Portal

Static, zero-runtime-dependency landing site, interactive Digital Diet playground, verified SLM benchmark viewer, and cross-platform download portal (macOS, Windows, Linux desktop app + Chrome/Firefox extension; local AI model downloads in 1 click inside the desktop app).

## Deploy on Vercel (10 seconds)

This repo is configured so Vercel succeeds **either** from the repository root (`vercel.json`) **or** with **Root Directory** set to `web` (`web/vercel.json`):

1. Import `meryemeray/Big-Berlin-Hack-November-2026` in the Vercel dashboard.
2. *(Recommended)* Set **Root Directory** to `web` (Framework Preset auto-detects **Vite**).
3. Click **Deploy** — no environment variables or backend secrets are required.

Strict production security headers (`CSP` with `style-src 'self'`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) are already configured in `web/vercel.json` and root `vercel.json`.

## Live Release Asset Resolution

At runtime, the download hub checks the public GitHub Releases API for `meryemeray/Big-Berlin-Hack-November-2026` (validated against official GitHub release hosts only) and automatically wires:

- macOS `.dmg` & `.zip`
- Windows `.exe`
- Linux `.AppImage` & `.deb`
- Chrome/Firefox extension `.zip` / `.xpi`
- The live `219 MB` fine-tuned `nutriguard-lfm25-350m-v7-q4_k_m.gguf` (`v0.7-lfm25-350m`: real-feed champion)

Any platform binary not yet attached to a GitHub Release gracefully falls back to the Releases page and copyable local build command (zero dead links).

## Local Development

```bash
cd web
npm install
npm run dev      # http://127.0.0.1:5173
npm run check    # TypeScript check + Vitest unit tests + production build
```
