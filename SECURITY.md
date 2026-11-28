# Security

NutriGuard reads people's private social feeds, so the design goal is that feed content never
leaves the device. This file lists how that is enforced, how we scan, and which scanner findings
we reviewed and accepted, with the reason.

## Reporting a vulnerability

Please open a private security advisory on GitHub (Security → Report a vulnerability) instead of
a public issue.

## How the parts talk to each other

| Part | Listens on | Accepts requests from |
|---|---|---|
| Classifier bridge (`ml/experiments/nutriscore-v2/serve_local.py`) | `127.0.0.1:8787` only | the browser extension, the desktop app, `localhost` pages (CORS allowlist, never `*`) |
| Speech-to-text (`ml/speech-to-text/serve.py`) | `127.0.0.1:8788` only | browser extensions only: CORS preflights from web pages get `403`; `Host` header checked against DNS rebinding |
| Ollama (model runner) | `127.0.0.1:11434` | local only |

- **SSRF:** speech-to-text downloads only `https` links on Instagram's CDN (`*.cdninstagram.com`,
  `*.fbcdn.net`), and re-checks every redirect. The Distil bridge only accepts `http(s)` model
  server URLs (`DISTIL_BASE_URL`, `OLLAMA_URL`).
- **Secrets:** API keys (e.g. the optional Gradium key) live in git-ignored `.env` files. No key,
  token or `.env` file is in the git history (checked on Nov 28, 2026).
- **Extension:** permissions are `storage` plus `127.0.0.1:8787/8788`; overlays are built with
  DOM APIs in a Shadow DOM, never `innerHTML`.
- **Desktop app:** sandboxed renderer, context isolation, strict CSP, IPC only from the app's own
  page, loopback-only bridge address.

## Scanning

- [Aikido](https://www.aikido.dev/) on the repository (dependencies, code, secrets, licenses).
- Before each PR: `npm audit` in `browser-extension/`, `desktop-app/`, `web/`;
  `pip-audit -r` on both `requirements.txt` files; Semgrep (`p/default`, `p/secrets`).

As of Nov 28, 2026: **0 known vulnerable dependencies** (npm and Python). The classifier bridge's
`fastapi 0.115.6` pulled in `starlette 0.41.3` with 7 known vulnerabilities; both are now pinned
to fixed versions (`fastapi 0.165.0`, `starlette 1.10.0`).

## Reviewed and accepted findings

Pattern-based code scanners flag these. Each was checked by hand; none is exploitable.

| Finding | Where | Why it's safe |
|---|---|---|
| Insecure `http://` request | `browser-extension/src/entrypoints/background.ts` (3 calls) | The targets are `127.0.0.1:8787` / `:8788` on the same machine. Loopback traffic never touches a network, and browsers treat `127.0.0.1` as a secure context. TLS would add a self-signed certificate users must trust, which is worse. |
| `urllib.request.urlopen` with a non-literal URL | `ml/speech-to-text/stt.py` (Gradium call) | The URL is the constant `https://api.gradium.ai/api/speech/asr`. |
| same | `ml/distil-content-guard/serve_local.py` (2 calls) | Model server URLs come from the operator's own environment variables and are rejected at startup unless they are `http(s)`. |
| same | `ml/speech-to-text/try_feed.py`, `ml/speech-to-text/test_stt.py` | Local developer tools that only call `127.0.0.1`. |
