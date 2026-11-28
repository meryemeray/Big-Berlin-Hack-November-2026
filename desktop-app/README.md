# NutriGuard Desktop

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
| `npm run dist:mac` / `dist:win` / `dist:linux` | Installers in `release/` (unsigned, default icon)            |

## What it does

- **Content filters:** presets from `shared/policy.ts`, per-category Show / Warn / Blur / Remove for the model's taxonomy (`shared/contracts.ts`), sensitivity and trusted accounts.
- **Local model:** bridge status, model switching (re-applied after a bridge restart), cache, and a "Try your filters" box that classifies a post with the saved filters.
- Settings are saved as `settings.json` in the app's user-data folder, in the same `diet` shape the bridge takes in `POST /classify`.

## Security

Sandboxed renderer with context isolation and a narrow preload API; strict CSP; IPC only from the app's own page; the bridge address must be loopback; no navigation, new windows or permissions. `strictModeLocked` can't be changed through a settings write; it's reserved for the 2FA unlock.

## Not yet

- The extension doesn't read these settings yet.
- The model has no "explicit / sexual content" category; adding one needs a new flag and training data.
