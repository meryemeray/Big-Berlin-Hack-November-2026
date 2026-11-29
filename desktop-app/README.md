# Sift Desktop

Cross-platform desktop app (macOS, Windows, Linux) for choosing what you don't want to see and managing the local model. Built with **Electron + electron-vite**, vanilla TypeScript, and the extension's design tokens (`browser-extension/src/styles/tokens.css`).

## Run it

```bash
cd desktop-app
npm install
npm run dev
```

The model page talks to the local bridge on `127.0.0.1:8787`. Tested with Python 3.13:

```bash
uv venv ml/.venv --python 3.13
uv pip install --python ml/.venv/bin/python -r ml/experiments/nutriscore-v2/requirements.txt
ml/.venv/bin/python ml/experiments/nutriscore-v2/serve_local.py
```

## Scripts

| Script                                         | What it does                                                 |
| :--------------------------------------------- | :----------------------------------------------------------- |
| `npm run dev`                                  | App with hot reload                                          |
| `npm run check`                                | Typecheck, lint, Prettier, Vitest unit tests, Playwright E2E |
| `npm run test:e2e`                             | Builds, then drives the real app against a fake bridge       |
| `npm run dist:mac` / `dist:win` / `dist:linux` | Installers in `release/${version}/` (unsigned, Sift icons)   |

## What it does

- **App lock:** a password plus a code texted with Vonage Verify (or a one-time backup code) on every launch, after 15 minutes idle, on sleep and when the window closes. Optional strict mode: loosening filters needs a fresh code even while unlocked. See [App lock](#app-lock).
- **Content filters:** presets from `shared/policy.ts`, per-category Show / Blur / Remove for the model's taxonomy (`shared/contracts.ts`), Nutri-Score A–E floor (`maxGrade`), _Always show people I follow_, and _Your topics_ (custom blur/remove rules).
- **Local model:** bridge status, 1-click SHA-256 verified download of our fine-tuned `219 MB` LFM2.5-350M v7 GGUF from GitHub Releases, uninstalling downloaded local models (removes the Ollama model and any cached GGUF/Modelfile, with automatic fallback if active), model switching (re-applied after a bridge restart), cache clearing, and a "Try your filters" box that classifies a post with the saved filters.
- Settings are saved as `settings.json` (`0600`) in the app's user-data folder and synced live to the local bridge (`PUT /admin/diet`), which immediately updates the browser extension via `configVersion`.

## Security

Sandboxed renderer with context isolation and a narrow preload API; enforced CSP response headers; IPC accepted only from the app's own main frame; loopback-only bridge address; no navigation, new windows or permissions. While the app is locked, the main process refuses every settings and model call. `strictModeLocked` can't be changed through a settings write, only by the app lock.

## App lock

There's no account and no server: the lock lives on this computer. Because content filters can reveal sensitive personal topics (such as eating-disorder recovery or mental-health triggers), locking Sift protects both your privacy on shared machines and prevents impulsive overrides.

1. **First launch:** choose a password and add your mobile number (E.164). A code is texted to confirm the number, then eight backup codes are shown once. "Set up later" skips it (App lock page sets it up later).
2. **Every launch, after 15 min idle, on sleep, when the window closes:** password, then the texted code. No internet (e.g. the Wi-Fi-off demo)? Use a backup code. Each works once.
3. **Locked = logged out:** "Lock Sift" in the sidebar (or quitting, sleep, idle). Your filters keep working: the app keeps the bridge's filters and model in sync in the background, and the extension filters through the bridge. While locked, the bridge hides your filters, recent posts, and local stats (`GET /admin/diet`, `GET /live-log`, `GET /analytics/stats`), only takes admin changes the app signed, and the extension popup locks its looser switches.
4. **Strict mode** (App lock page): loosening a filter, switching bridge URLs or to a non-fine-tuned model, turning strict mode off, regenerating backup codes, or removing the lock needs a fresh code, even while unlocked. The browser extension's popup locks its looser switches, and the bridge only takes admin changes the app signed.

Texting codes works out of the box: the app sends them through Sift's SMS relay on Vercel (`web/api/verify.ts`, `https://web-jade-theta-17.vercel.app/api/verify`), which holds the team's Vonage keys. The relay only reports whether a code matched. The unlock tokens are still signed on this computer with its own key, and nothing about the lock leaves it.

To text through your own Vonage account instead, copy `.env.example` to `.env.local` in the repo root (or `desktop-app/`) and fill in `VONAGE_API_KEY`, `VONAGE_API_SECRET` and optionally `VONAGE_BRAND_NAME`. The packaged app reads `.env.local` from its app data folder. Keys stay in the main process. In development, `NUTRIGUARD_VERIFY_URL` points the app at another relay (for example `vercel dev` on loopback).

**Security choices**

- Password: salted scrypt (N = 2^15, r = 8, p = 1, 32-byte key, parameters stored with the hash), compared in constant time. Backup codes: 8 × 8 characters from an alphabet without look-alikes, scrypt-hashed, single use.
- `lock.json` in the app data folder (mode 0600) holds only hashes, the phone number and a random 256-bit key. No `safeStorage`: the hashes aren't secrets worth a keychain prompt, and encrypting them wouldn't stop someone who can read your files.
- Rate limits survive a restart: 5 wrong passwords or codes, then 30 s, doubling up to 15 min. Texts: at most 10 an hour, "Send a new code" waits 45 s while a code is pending.
- Vonage Verify v2 through the team client (`src/lib/partners/vonage.ts`): start, check, cancel; wrong code, expired, 409 (code still on its way), 429 and bad keys are told apart. A successful check comes with the team's HMAC unlock token, checked again in the app.
- Lock state and the bridge: the app writes `~/.nutriguard/desktop-lock.json` (`strictMode`, `unlockedUntil`, key) inside a `0700` directory. `unlockedUntil` is a 90 s lease renewed every 30 s while unlocked and 0 when locked, so a quit or crashed app reads as locked. While locked or in strict mode, `PUT /admin/diet`, `POST /admin/model`, `POST /admin/cache/clear`, and `POST /admin/telemetry/*` (all bridges, `ml/desktop_lock.py`) only accept an `X-NutriGuard-Unlock` HMAC token from the app, valid 60 s; while locked, `GET /admin/diet`, `GET /live-log`, and `GET /analytics/stats` need it too. The header isn't in the bridge's CORS allowlist, so web pages and the extension can't send it.
- Limits: it's a local lock. Anyone who can edit your files can delete `lock.json` (that's also the way back if you forget the password). The idle timer counts input in the app window.

**Testing:** E2E runs send every Vonage call to a fake server on loopback (`NUTRIGUARD_FAKE_VONAGE_URL`, ignored in the packaged app) and never read your `.env.local`, so no real text is sent.

## Not yet

- The model has no dedicated "explicit / sexual content" category; adding one needs a new flag and training data.
