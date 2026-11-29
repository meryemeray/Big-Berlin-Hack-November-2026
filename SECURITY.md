# Security

Sift reads people's private social feeds and stores personal content filters (which can reveal sensitive topics such as eating-disorder recovery or mental-health triggers). Both the feed content and the filter configuration are treated as sensitive personal data that must stay on the user's device. This file documents how that is enforced, how we scan, and which scanner findings we reviewed and accepted.

## Reporting a vulnerability

Please open a private security advisory on GitHub (Security → Report a vulnerability) instead of a public issue.

## Local Services & Trust Boundaries

| Part | Listens on | Security controls |
|---|---|---|
| Canonical classifier bridge (`ml/experiments/nutriscore-v2/serve_local.py`) | `127.0.0.1:8787` only | Strict CORS allowlist (never `*`), `Host` header loopback check (DNS rebinding defense), `Content-Type: application/json` required on mutations (CSRF preflight barrier), `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, loopback-only upstream model URLs with redirects & env proxies disabled |
| Alternative / Apple Silicon bridges (`ml/distil-content-guard/serve_local.py`, `serve_local_mps.py`, `eval_lfm25_lora.py`) | `127.0.0.1` only | Loopback bind enforced at startup, `Host` header loopback check, JSON-only mutations, Instagram CDN allowlist + no-redirect + 2 MiB & 25 MP decompression-bomb caps on OCR image fetches |
| Speech-to-text (`ml/speech-to-text/serve.py`) | `127.0.0.1:8788` only | Browser extension origins only (`403` on web preflights), `Host` header check, JSON-only `POST`, `X-Content-Type-Options: nosniff`, in-memory PyAV decoding (zero temp audio files) |
| Ollama / `llama-server` | `127.0.0.1:11434` / `:8080` | Local loopback only (`is_allowed_loopback_url`) |

## 2FA Privacy Lock & Logged-Out Privacy Mode

- **Why:** Personal filter presets, custom topics, and recent classification logs can expose sensitive medical or mental-health context on shared computers, and strict mode prevents impulsive late-night filter weakening.
- **Storage & crypto:** `desktop-app` stores OWASP-strength `scrypt` (`N=2^15, r=8, p=1`) password and single-use backup-code hashes in `lock.json` (`0600`) and shares a 256-bit HMAC signing key + 90 s lease (`unlockedUntil`, renewed every 30 s, zeroed on lock/quit) via `~/.nutriguard/desktop-lock.json` (`0600`, parent dir `0700`). Active diets persist to `~/.nutriguard/active_diet.json` (`0600`).
- **Bridge enforcement (`ml/desktop_lock.py`):** While locked or in strict mode, `PUT /admin/diet`, `POST /admin/model`, `POST /admin/cache/clear`, and `POST /admin/telemetry/*` require a short-lived (60 s) `X-NutriGuard-Unlock` HMAC-SHA256 token signed by the Electron main process, and unsigned per-request `diet` / `modelOverride` overrides on `POST /classify` are ignored. While locked, `GET /admin/diet`, `GET /live-log`, and `GET /analytics/stats` return `423 Locked` and `GET /health` masks `activePreset`. Because `X-NutriGuard-Unlock` is intentionally excluded from `Access-Control-Allow-Headers`, web pages and extensions cannot send or read it.

## Client, Outbound & Supply-Chain Boundaries

- **Locked presets:** A preset that ships locked (`ed_recovery`) cannot be unlocked by a request, and while it is locked, per-request rules, severity, and allowlists can only make it stricter (`policy_engine.py` and `shared/policy.ts`).
- **Browser extension (`browser-extension/`):** Least-privilege manifest permissions (`storage`, `http://127.0.0.1:8787/*`, `http://127.0.0.1:8788/*`). Overlays render inside Shadow DOM with zero `innerHTML`/`outerHTML`/`insertAdjacentHTML` (enforced by ESLint `no-restricted-properties` on `src/**`). MAIN-world preload `CustomEvent` payloads are re-validated in the ISOLATED world; post identity comes only from `instagram.com` permalinks and LinkedIn profile handles (never display names); "Show anyway" ignores synthetic (`isTrusted === false`) clicks; spoken transcripts are never dumped to console logs.
- **Desktop app (`desktop-app/`):** Sandboxed renderer, `contextIsolation: true`, narrow `contextBridge` API (no Node / raw `ipcRenderer`), enforced `Content-Security-Policy` response headers, main-frame-only IPC verification, loopback-only bridge URLs, strict HTTPS GitHub Releases allowlist for 1-click GGUF downloads.
- **Web portal (`web/`, `vercel.json`):** Zero runtime dependencies, zero `innerHTML`, `on*`/`javascript:` filtering in `dom.ts`, `Content-Security-Policy` with `style-src 'self'`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, and HTTPS GitHub Releases allowlist.
- **SSRF & outbound integrations:**
  - Media/STT fetchers only allow `https://` on `*.cdninstagram.com` / `*.fbcdn.net` (port 443, no userinfo/control chars/`..`), refusing all 3xx redirects.
  - Macro partner clients (`src/lib/partners/`) apply the public-domain SSRF blocklist (`shared/security.ts`: private/loopback/metadata hosts, IP literals, and wildcard-DNS names such as `10.0.0.1.nip.io` or `localtest.me`), same-site filtering of every Tavily map and extract URL (off-site results are dropped, not cited), `x-goog-api-key` header auth (never `?key=` URL params) + `https://` + retrieved-corpus citation filtering in Gemini (an empty corpus grounds nothing), range-checked rubric scores and length-capped model text, `redirect: "error"` + explicit timeouts across all clients, parameterized static SQL in ClickHouse (zero SQL string interpolation), and no ClickHouse password ever sent over plaintext `http://` (loopback `http://` works only password-less).
  - Opt-in ClickHouse telemetry enforces a strict 7-field allowlist (`validateAnonymousTelemetry()`) that rejects any payload containing post text, captions, authors, or user identifiers.
- **Supply-chain integrity (`CWE-494`):** All remote Hugging Face base model loads (`ml/distil-content-guard/serve_local_mps.py`, `ml/experiments/nutriscore-v2/eval_lfm25_lora.py`) pin exact 40-character commit SHAs (`revision=...`), local LoRA adapter loads enforce `local_files_only=True`, and GGUF downloads verify SHA-256 digests (`scripts/pull-model.*`, `desktop-app/src/main/model-downloader.ts`).
- **Secrets:** API keys live only in git-ignored `.env` / `.env.local` files; `scripts/security-gate.mjs` and `scripts/security-gate.ps1` verify zero tracked secrets, `.env` files, or binary model weights.

## Scanning

- [Aikido](https://www.aikido.dev/) on the repository (dependencies, code, secrets, licenses).
- Local pre-flight gate (macOS / Linux / Windows): `node scripts/security-gate.mjs` (and PowerShell `scripts/security-gate.ps1`).
- Package & SAST audits before each PR: `npm audit` = **0 vulnerabilities** across `browser-extension/`, `desktop-app/`, and `web/`; `pip-audit` = **0 vulnerabilities** across `ml/experiments/nutriscore-v2/requirements.txt` and `ml/speech-to-text/requirements.txt`; Bandit SAST = **0 High / 0 Medium** across production Python code.

Dependency pins: `fastapi==0.165.0`, `starlette==1.10.0`, `uvicorn==0.55.0`, `pydantic==2.14.4`, `httpx==0.29.0`, `PyYAML==6.0.4`, and `pillow >= 11.0.0` (cleanly resolving `AIKIDO-2026-10923`, `AIKIDO-2026-463717`, `CVE-2026-48710`, and `CVE-2025-62727` upstream with zero conflicting transitive dependencies). `av==18.1.1` in `ml/speech-to-text/` carries PyAV's use-after-free fixes (`CVE-2026-135736`, `CVE-2026-135743`); 18.1.1 was released after 19.0.2 and no 19.x release has them yet, so move to 19.x only once one does.

## Reviewed and accepted findings

Pattern-based code scanners flag these. Each was checked by hand; none is exploitable.

| Finding | Where | Why it's safe |
|---|---|---|
| Plain `http://` request | `browser-extension/src/entrypoints/background.ts`, `desktop-app/src/core/bridge-url.ts`, `ml/experiments/nutriscore-v2/serve_local.py` | Targets are strictly validated to local loopback (`127.0.0.1` / `localhost` / `[::1]`). Loopback traffic never leaves the machine, and browsers treat `127.0.0.1` as a secure context. Self-signed localhost TLS certificates would degrade user security. |
| `urllib.request.urlopen` with non-literal URL | `ml/speech-to-text/stt.py` (Gradium call) | Targets the hardcoded HTTPS constant `https://api.gradium.ai/api/speech/asr` using a custom `_NoRedirects` opener so `x-api-key` can never follow a redirect. |
| same | `ml/distil-content-guard/serve_local.py`, `ml/experiments/nutriscore-v2/media_augment.py` | Model server URLs come from operator env vars validated to loopback/allowed `http(s)`; remote media URLs are restricted to HTTPS `*.cdninstagram.com`/`*.fbcdn.net` with redirects unconditionally refused and a 2 MiB read cap. |
| same | `ml/speech-to-text/try_feed.py`, `ml/speech-to-text/test_stt.py` | Local developer CLI and unit tests calling `127.0.0.1` only. |
| Inline `<script>`/`<style>` in offline cockpit | `demo-offline/demo-feed.html` | Single-file zero-CDN artifact designed to open directly from disk with Wi-Fi OFF; enforces zero `innerHTML`, zero `eval`, and a `<meta>` CSP pinning `connect-src` strictly to `127.0.0.1:8787`/`localhost:8787`. |
| `insertAdjacentHTML` in Playwright E2E test | `browser-extension/e2e/extension.spec.ts` | Test-only harness injecting synthetic mock Instagram feed HTML into an isolated Playwright browser fixture; shipped extension code (`src/**`) enforces zero HTML sinks via ESLint. |
| Bridge admin endpoints without login | `ml/experiments/nutriscore-v2/serve_local.py` (`/admin/*`) | The bridge binds `127.0.0.1` only, rejects non-loopback `Host` headers (DNS rebinding) and non-allowlisted CORS origins, and requires `Content-Type: application/json` on mutations, so web pages cannot reach these routes. Whenever the desktop app is locked or in strict mode they also require its signed `X-NutriGuard-Unlock` token. A local process running as the same user could already edit `~/.nutriguard/` directly, so a login would add no boundary. |
| Host-page DOM tampering can undo the overlay | `browser-extension/src/guard/feed-guard.ts` | The content script shares the DOM with the page it filters, so the site itself (Instagram, LinkedIn) could always remove our attributes or overlay. This is inherent to any content-filtering extension. Sift protects the user from the feed's content, not from the platform's own code, and nothing private is exposed when that happens. Reveal clicks must be real user input, and media that load late are re-measured and fully blurred. |
