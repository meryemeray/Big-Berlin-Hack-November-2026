<p>
  <img src="assets/sift-logo.svg" width="56" height="56" alt="Sift logo" />
</p>

# Sift

> **On-device AI Content Nutri-Score (A–E) overlay for Instagram Web & LinkedIn paired with a live Platform Claims-vs.-Reality Digital Nutrition Index.** *(Internal package & model prefix: `nutriguard` / `nutrilabel`.)*
>
> Built for **BIG BERLIN HACK** (Nov 28–29, 2026) · Primary Track: **Going Offline by Distil Labs**

**[Website & downloads](https://web-meryemeray.vercel.app)** · **[Latest release (`v0.7.1-sift`)](https://github.com/meryemeray/Big-Berlin-Hack-November-2026/releases/latest)** · **[3-minute judge demo](JUDGES_DEMO_GUIDE.md)** · **[Security](SECURITY.md)**

---

## What It Does

Every food item in Europe carries a **Nutri-Score (A–E)** so people know what they consume before they eat it. Social feeds have the opposite: political ragebait, eating-disorder / body-image triggers, crypto/AI-guru scams, doom manipulation, and dark-pattern urgency hit users before they can react — while sending private feed content to cloud LLMs destroys privacy and fails offline.

**Sift** closes that loop privately on-device:
1. **Micro Layer — 100% Local & Offline Extension + Desktop Companion (`browser-extension/`, `desktop-app/`):**
   - Intercepts posts on **Instagram Web** (feed + Reels) and **LinkedIn** via semantic DOM + preload network tapping.
   - Sends text/metadata strictly to localhost (`http://127.0.0.1:8787/classify`) backed by fine-tuned **Distil Labs** Small Language Models (`LFM2.5-350M` 219 MB Q4_K_M & `Qwen3.5-0.8B`), plus optional offline RapidOCR and `faster-whisper` Reel speech-to-text (`127.0.0.1:8788`).
   - Stamps each post with a live **A–E Content Nutri-Score** and applies user-configurable Digital Diet controls (per-category Show/Blur/Remove, Nutri-Score A–E floor, *Always show people I follow*, *Your topics*, always preserving *Show post anyway*). **Zero feed text leaves the device.**
   - Protects personal filters with an optional **2FA Privacy Lock & Logged-Out Privacy Mode** (password + Vonage Verify SMS / backup codes): because filter settings can reveal sensitive topics like eating-disorder recovery or mental-health triggers, locking the desktop app hides settings and recent logs across both the app and local bridge while keeping feed protection running silently.
2. **Macro Layer — Platform Claims-vs.-Reality Index (`src/lib/partners/`, `clickhouse/`, `demo-offline/`):**
   - Audits what platforms *claim* in ToS & Privacy Policies via a 4-stage **Tavily** pipeline (`map → extract → news + review search`) + **Google DeepMind Gemini** dual-engine (`gemini-decision-1` calibrated rubric + `gemini-4-hydrogen` verbatim citations & multimodal screenshot audit). Every quote, scam signal, and exit-friction fact must cite a URL Tavily actually retrieved.
   - Contrasts policy claims against opt-in, strictly anonymous aggregate Nutri-Score rollups in **ClickHouse** (`AggregatingMergeTree` + Materialized Views), verified with **Aikido Security**. Shown in the offline **Judge Cockpit** (`demo-offline/`, Tab 3), the extension popup's platform nutrition facts, and the `scripts/scan-macro.mjs` CLI.

---

## Repository Architecture

```text
.
├── Planning/
│   ├── Background/                  # Hackathon rules, Distil Labs track brief, side challenges
│   └── Roadmap/MASTER_PLAN.md       # System architecture, content rulebook, QA gates & timeline
├── shared/                          # Canonical cross-language contracts & guards (zero external deps)
│   ├── contracts.ts                 # TypeScript interfaces (PostSignal, SlmPerception, LocalVerdict, MacroLabel)
│   ├── policy.ts                    # <0.1ms deterministic Local Diet Policy Engine & mental-health presets
│   ├── security.ts                  # SSRF public-domain validator & strict anonymous telemetry privacy gate
│   ├── schemas/verdict.schema.json  # Canonical JSON Schema shared by Ollama/llama-server, Pydantic & Zod
│   └── fixtures/                    # Golden Instagram + LinkedIn posts & seeded Macro platform labels
├── assets/sift-logo.svg             # Canonical minimalist Sift SVG mark (shared across desktop, extension, web)
├── desktop-app/                     # Electron settings app: filters, 2FA privacy lock & 1-click GGUF download
├── browser-extension/               # Manifest V3 Chrome/Firefox Extension (WXT + TypeScript + Vitest + Playwright)
│   ├── src/adapters/                # Live-verified Instagram (feed + Reels + preload tap) & LinkedIn extractors
│   ├── src/core/                    # Classifier interface, bridge transport, strict-mode & Nutri-Score rules
│   ├── src/entrypoints/             # MV3 background SW, feed content script, preload tap & popup UI
│   ├── src/guard/                   # FeedGuard (SPA-safe MutationObserver, display:contents blur, media pause)
│   └── src/overlay/                 # Shadow-DOM blocked card (100% DOM nodes, zero innerHTML)
├── web/                             # Static landing page, Digital Diet playground, benchmarks & download portal
│   └── api/verify.ts                # Hosted Vonage SMS relay for the desktop 2FA lock (Vercel function)
├── ml/
│   ├── desktop_lock.py              # Shared HMAC-SHA256 desktop lock verifier across all local Python bridges
│   ├── distil-content-guard/        # Distil Labs Qwen3.5-0.8B & Apple Silicon MPS local bridges
│   ├── speech-to-text/              # Offline faster-whisper Reel/video-ad STT service (127.0.0.1:8788)
│   └── experiments/                 # Parallel post-training variants evaluated on the frozen 168-row suite
│       ├── nutriscore-v2/           # LFM2.5-350M v7 (219 MB) & 1.2B Pro (697 MB), 378→754-row dataset, RapidOCR & bridge
│       ├── lfm2_12b_user_diet/      # Policy-conditioned counterfactual natural-language User-Diet experiment
│       └── qwen3_06b_multisurface/  # Multi-surface (social + checkout dark patterns + unfair ToS) experiment
├── src/lib/partners/                # Typed partner REST clients (Tavily, Gemini, ClickHouse, Vonage, orchestrator)
├── clickhouse/                      # 3-layer OLAP schema (MergeTree + AggregatingMergeTree MVs + AI traces) & seeder
├── demo-offline/                    # Same-origin offline IG + LinkedIn 3-Tab Judge Cockpit (Wi-Fi OFF proof)
├── scripts/                         # Model pullers, automated tests & cross-platform Aikido security gates
├── .github/workflows/release.yml    # Tag-triggered macOS / Linux / Windows installer + extension release build
├── JUDGES_DEMO_GUIDE.md             # 3-minute live demo script & 6-partner judging rubric map
├── SECURITY.md                      # Threat model, 2FA privacy lock, scanner hygiene & reviewed findings
└── vercel.json                      # Vercel root deployment config with strict CSP & HSTS headers
```

---

## Verified Offline Benchmark (168 Frozen Golden + Adversarial & 186 Real Chrome Posts)
Measured locally offline on an entry-level laptop GPU (NVIDIA MX450 2 GB VRAM) ([shared/artifacts/benchmark.json](shared/artifacts/benchmark.json), full `v0.7` model card in [ml/experiments/nutriscore-v2/iterations/v0.7.md](ml/experiments/nutriscore-v2/iterations/v0.7.md)):

| Model | Size | Frozen 168 Acc | Macro-F1 | Safety Recall | Hard-Neg FPR | JSON Valid | 186 Real Chrome (FPR / Rec / BinAcc) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `regex` baseline | — | 45.8% | 45.1% | 50.9% | 44.2% | 100.0% | — |
| `heuristic-dev` baseline | — | 83.3% | 84.7% | 86.0% | 11.6% | 100.0% | — |
| `base-lfm2-350m` *(untuned)* | 229 MB | 33.9% | 7.3% | 0.0% | 0.0% | 0.6% | — |
| `base-qwen3-0.6b` *(untuned)* | 522 MB | 33.3% | 10.4% | 5.3% | 9.3% | 26.8% | — |
| `distil-lfm2-350m-v1` *(Distil Labs v0.1)* | 229 MB | 94.0% | 94.0% | 100.0% | 14.0% | 99.4% | — |
| `distil-lfm2-350m-v2` *(Distil Labs v0.2)* | 219 MB | 90.5% | 90.0% | 98.2% | 11.6% | 97.6% | 28.3% FPR / 72.6% Rec / 72.0% |
| **`distil-lfm2-350m-v7` (Default Release `v0.7` Q4_K_M)** | **219 MB** | **95.8%** *(97.9% adv)* | **95.1%** | **100.0%** | **2.3%** | **100.0%** | **6.2% FPR / 80.8% Rec / 88.7%** |
| **`distil-lfm25-12b-v7` (Pro Release `v0.7` Q4_K_M)** | **697 MB** | **97.0%** *(98.3% gold)* | **97.0%** | **98.2%** | **0.0%** | **100.0%** | **0.0% FPR (0/113!) / 82.2% Rec / 93.0%** |

- **Real-world `v0.7` leap (`v0.2 → v0.7`, strictly zero-leakage across 7 live Chrome audit passes = 186 real Instagram, Reels & LinkedIn posts):** Real-feed false positives dropped **4.5x** on `350M` (`28.3% → 6.2%`, with **`0.0%` FPR across Passes 5, 6 & blind Pass 7** — zero false flags on makeup, GRWM/OOTD, skincare, women's fitness, curvy lingerie, honest ads, or physician debunks!) while boosting real-feed harm recall (`72.6% → 80.8%`), `28/28` Messy Real-World, `100.0%` strict `oneOf` JSON validity, and **~901 ms p50** on a 2 GB laptop GPU. The optional `1.2B` Pro tier reaches **`0.0%` FPR (`113/113`)**, **`30/30` Reality Matrix (`65/65`)**, and **`96.0%` exact 7-class accuracy (`24/25`) on blind Pass 7**.

---

## Model Training & Shared Weights Workflow (Distil Labs + GitHub Releases)

> Full team contract & iteration ledger (`v0.1 → … → v0.7`): [ml/experiments/nutriscore-v2/INCREMENTAL_TRAINING.md](ml/experiments/nutriscore-v2/INCREMENTAL_TRAINING.md)

Distil Labs runs are scoped per user account and always train fresh from the base model (`LiquidAI/LFM2.5-350M` or `Qwen/Qwen3.5-0.8B`), outputting a ~96 MB LoRA adapter (`model.tar`) that is gitignored to keep the repository lightweight. To avoid duplicate training runs and ensure every teammate runs the exact same checkpoint, we follow a **3-rule workflow backed by GitHub Releases**:

1. **One canonical dataset in Git (`ml/experiments/nutriscore-v2/`):**
   - Teammates contribute new training seeds, failure-mode fixes, and hard negatives via PRs to `ml/experiments/nutriscore-v2/dataset_sources/train_seeds.py` and `config.yaml`.
   - Keep `golden_eval.py` and `adversarial_eval.py` **frozen** so every release (`v0.1 → v0.2 → …`) is apples-to-apples comparable on the same 168-row suite.
   - Run `python ml/experiments/nutriscore-v2/build_dataset.py` to regenerate `data/distil_upload/` and verify zero data leakage.
2. **One person trains the official release on Distil Labs:**
   - After dataset PRs merge to `main`, one designated trainer runs the Distil Labs pipeline (`distil dataset create` → `expand-synthetic` → `slm create-from-dataset` → `slm download`), exports the merged `Q4_K_M` GGUF, and benchmarks it with `benchmark.py` to confirm it beats the previous release.
3. **One weight distribution channel (GitHub Releases + `scripts/pull-model.sh`):**
   - The trainer publishes the winning checkpoint (`Modelfile`, `*-q4_k_m.gguf`, and `*-lora.tar`) to a versioned GitHub Release and updates `NUTRIGUARD_MODEL_TAG` (and asset defaults) in `scripts/pull-model.sh`, `scripts/pull-model.ps1`, and `desktop-app/src/main/model-downloader.ts`:
     ```bash
     gh release create v0.7-lfm25-350m \
       --repo meryemeray/Big-Berlin-Hack-November-2026 \
       Modelfile nutriguard-lfm25-350m-v7-q4_k_m.gguf nutriguard-lfm25-350m-v7-lora.tar
     ```
   - Every teammate pulls the exact same weights locally with **one command** after `git pull` (no retraining needed):
     ```bash
     ./scripts/pull-model.sh
     ```
     This downloads the pinned release (`v0.7-lfm25-350m`, `219 MB` Q4_K_M), extracts the LoRA adapter into gitignored `ml/experiments/nutriscore-v2/slm-artifact/` (for PyTorch / Apple Metal), and registers `nutriguard-lfm2-350m-v7` in local Ollama if installed.

---

## Partner Technology Integrations (6 Partners)

| Partner | Integration Role | Key Files |
| :--- | :--- | :--- |
| **Distil Labs** *(Primary Track)* | On-device fine-tuned SLMs (`Qwen3.5-0.8B` & `LFM2.5-350M`), synthetic expansion, base-vs-tuned held-out benchmarks | `ml/distil-content-guard/`, `ml/experiments/nutriscore-v2/` |
| **Google DeepMind (Gemini)** | `gemini-decision-1` (`v1beta`, 0 output tokens, calibrated 5-pillar scores) + `gemini-4-hydrogen` (verbatim ToS receipts & multimodal screenshot audit) | `src/lib/partners/gemini.ts`, `scripts/scan-macro.mjs` |
| **Tavily** | Visible 4-stage forensic pipeline: `map()` legal URLs → batched `extract()` Markdown → `search(topic:"news")` regulatory incidents → best-effort user-review scam search | `src/lib/partners/tavily.ts` |
| **ClickHouse** | 3-layer OLAP (`MergeTree` snapshots + `raw → MV → AggregatingMergeTree` hourly rollups + `ai_benchmark_traces`) with parameterized HTTP bindings | `clickhouse/schema.sql`, `src/lib/partners/clickhouse.ts` |
| **Vonage** | Verify v2 SMS 2FA flow + server-signed HMAC-SHA256 unlock tokens for Strict Mental-Health Mode, via a hosted relay so installs need no Vonage keys | `src/lib/partners/vonage.ts`, `web/api/_lib/verify-relay.ts` |
| **Aikido Security** | Continuous SAST, SCA, secret scanning & automated local pre-flight gates (`0` `.innerHTML`, strict CORS, SSRF guard, parameterized SQL) | `shared/security.ts`, `scripts/security-gate.mjs`, `scripts/security-gate.ps1` |

---

## Quickstart & Verification

### 1. Environment Setup
Copy `.env.example` to `.env.local` and populate any partner keys you want to test live (`.env.local` is gitignored — never commit secrets):
```bash
cp .env.example .env.local
```

### 2. Run the Browser Extension (`browser-extension/`)
```bash
cd browser-extension
npm install
npm run check     # typecheck + lint + Vitest unit tests + Playwright mock-feed E2E
npm run dev       # builds browser-extension/dist/chrome-mv3-dev for Chrome Load Unpacked
```

### 2b. Run the Desktop App (`desktop-app/`)
```bash
cd desktop-app
npm install
npm run check     # typecheck + lint + Vitest + Playwright Electron E2E
npm run dev       # content filters, 2FA privacy lock & local model settings
```

### 2c. Run the Landing Page & Download Portal (`web/`)
```bash
cd web
npm install
npm run check     # TypeScript check + Vitest unit tests + Vite production build
npm run dev       # http://127.0.0.1:5173
```

### 3. Pull the Fine-Tuned Model & Run the Canonical Local Bridge (`127.0.0.1:8787`)
Pull our published post-trained **Distil Labs `LFM2.5-350M` v0.7 (`219 MB` Q4_K_M)** directly into Ollama (or use the 1-click download button inside `desktop-app/`):
```bash
# macOS / Linux
bash scripts/pull-model.sh
# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File scripts/pull-model.ps1
```
Then launch the single canonical bridge (auto-selects `distil-lfm2-350m-v7` and serves Extension + Desktop App + RapidOCR + optional Reel STT `:8788` + offline demo feed):
```bash
pip install -r ml/experiments/nutriscore-v2/requirements.txt
ENABLE_OCR=1 python ml/experiments/nutriscore-v2/serve_local.py
# Optional offline Reel speech-to-text service (127.0.0.1:8788):
# python ml/speech-to-text/serve.py
# Same-origin offline demo feed (works with Wi-Fi physically OFF):
# http://127.0.0.1:8787/demo-feed
# Live in-memory inspection & local stats (hidden with 423 Locked while
# the desktop app's 2FA privacy lock is locked):
# http://127.0.0.1:8787/live-log
# http://127.0.0.1:8787/analytics/stats
# Public ClickHouse AggregatingMergeTree platform rollups:
# http://127.0.0.1:8787/analytics/platforms
```

### 3b. Optional ClickHouse Cloud Bootstrap (Real-Time OLAP + AI Benchmark Observability)
Add `CLICKHOUSE_URL`, `CLICKHOUSE_USER`, and `CLICKHOUSE_PASSWORD` to `.env.local` (and set `NUTRIGUARD_CLICKHOUSE_TELEMETRY=1` to opt into streaming strictly anonymous 7-field counts — zero post text, zero authors, zero user IDs):
```bash
python clickhouse/bootstrap_clickhouse.py --dry-run          # verify DDL & payloads offline
python clickhouse/bootstrap_clickhouse.py                    # apply schema.sql, seed benchmarks & 50k rollups
```

### 4. Run All Automated Checks & Aikido Security Gate
The Node suites import TypeScript directly, so they need **Node 24+** (see `.nvmrc`).
```bash
# Cross-platform security gate (macOS / Linux / Windows) + Node suites
node scripts/security-gate.mjs
node --test scripts/test-shared.mjs scripts/test-partners.mjs scripts/test-demo.mjs
python -m unittest discover -s ml/experiments/nutriscore-v2/tests -v
```
```powershell
# Windows all-in-one runner
powershell -ExecutionPolicy Bypass -File scripts/verify-all.ps1
```
Verifies:
1. Strict zero-leakage dataset audit (`0` schema errors, `0` shared authors, `0` golden 5-gram collisions, max TF-IDF cosine `< 0.65`; evolved from `378` v1 rows to `754` v7 rows)
2. Python ML, Local Policy Engine, dual-shape bridge, 2FA lock enforcement & strict CORS/Host tests
3. Node shared contract, 17-vector SSRF blocklist & strict anonymous telemetry privacy tests
4. Node partner client tests (Tavily, Gemini Dual-Engine, ClickHouse, Vonage 2FA, Orchestrator) & offline demo suite
5. Frozen 168-row benchmark export (`shared/artifacts/benchmark.json`)
6. Repo-wide Aikido pre-flight static security gate (`0` SAST antipatterns, `0` leaked secrets, `0` tracked weights/envs, `0` broken doc links)

---

## Consumer Deployment Path (PC & Phone — 100% Offline)
Training a **350M-parameter model (`LFM2.5-350M`, `219 MB` v7 Q4_K_M)** — with an optional **1.2B Pro tier (`697 MB`)** — unlocks zero-cloud consumer packaging across every device:
- **Shipped Today (`desktop-app/` + `browser-extension/` + `web/`):** Cross-platform Electron companion app (macOS/Windows/Linux, 2FA privacy lock, 1-click `219 MB` GGUF downloader) paired over `127.0.0.1:8787` with the Manifest V3 Chrome/Firefox extension and the canonical local Python/Ollama bridge (`serve_local.py`).
- **Roadmap — 1-Click WebGPU Browser Extension:** Run quantized `LFM2.5-350M` directly inside an MV3 Offscreen Document via WebGPU / ONNX Runtime Web (cached once in `IndexedDB`), eliminating the local bridge install.
- **Roadmap — Signed All-in-One Desktop Installer:** Code-signed Electron `.exe`/`.dmg`/`.AppImage` bundling `llama-server` + RapidOCR/Whisper ONNX directly over Chrome Native Messaging.
- **Roadmap — Android:** Native app bundling the ~219 MB model via ExecuTorch / `llama.cpp` JNI (NPU-accelerated) + `AccessibilityService` + `SYSTEM_ALERT_WINDOW` to blur/remove flagged posts inside native Instagram, TikTok, and LinkedIn apps without root.
- **Roadmap — iOS:** Companion app + Safari Web Extension running `LFM2.5-350M` on Apple Neural Engine (CoreML / MLX via App Group) paired with `FamilyControls` / `ManagedSettings` for strict mental-health mode.

---

## Security & Privacy Guarantees
- **100% On-Device Feed Parsing:** Raw post captions, `img[alt]` descriptions, authors, and personal diet settings never leave `127.0.0.1`.
- **Strict Telemetry Privacy Invariant:** `validateAnonymousTelemetry()` rejects any telemetry payload containing extra fields (`text`, `caption`, `author`, `userId`, etc.).
- **Zero-XSS Overlays:** All extension and demo-feed DOM elements are built with `document.createElement` + `.textContent` inside Shadow DOM (zero `.innerHTML` or `dangerouslySetInnerHTML`).
- **SSRF & SQLi Immunity:** Public domain validation blocks private/loopback/metadata/hex/decimal/userinfo vectors before Tavily calls; ClickHouse queries use strict `param_*` bindings.
