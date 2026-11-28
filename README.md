# NutriLabel × NutriGuard

> **On-device AI Content Nutri-Score (A–E) overlay for Instagram Web & LinkedIn paired with a live Platform Claims-vs.-Reality Digital Nutrition Index.**
>
> Built for **BIG BERLIN HACK** (Nov 28–29, 2026) · Primary Track: **Going Offline by Distil Labs**

---

## What It Does

Every food item in Europe carries a **Nutri-Score (A–E)** so people know what they consume before they eat it. Social feeds have the opposite: political ragebait, eating-disorder / body-image triggers, crypto/AI-guru scams, doom manipulation, and dark-pattern urgency hit users before they can react — while sending private feed content to cloud LLMs destroys privacy and fails offline.

**NutriLabel × NutriGuard** closes that loop privately on-device:
1. **Micro Layer — 100% Local & Offline Chrome Extension (`browser-extension/`):**
   - Intercepts posts on **Instagram Web** (feed + Reels) and **LinkedIn** via semantic DOM + preload network tapping.
   - Sends text/metadata strictly to localhost (`http://127.0.0.1:8787/classify`) backed by fine-tuned **Distil Labs** Small Language Models (`Qwen3.5-0.8B` & `LFM2.5-350M`).
   - Stamps each post with a live **A–E Content Nutri-Score** and applies user-configurable mental-health & Digital Diet controls (`allow`, `warn`, `blur`, `skip` — always preserving *Show post anyway* / *Undo*). **Zero feed text leaves the device.**
2. **Macro Layer — Platform Claims-vs.-Reality Index (`src/lib/partners/`, `clickhouse/`):**
   - Audits what platforms *claim* in ToS & Privacy Policies via a 3-stage **Tavily** pipeline (`map → extract → news`) + **Google DeepMind Gemini** dual-engine (`gemini-decision-1` calibrated rubric + `gemini-4-hydrogen` verbatim citations & multimodal screenshot audit).
   - Contrasts policy claims against opt-in, strictly anonymous aggregate Nutri-Score rollups in **ClickHouse** (`AggregatingMergeTree` + Materialized Views), protected by **Vonage Verify v2** Strict-Mode 2FA and verified with **Aikido Security**.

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
├── desktop-app/                     # Electron settings app: content filters & local model (macOS, Windows, Linux)
├── browser-extension/               # Manifest V3 Chrome Extension (WXT + TypeScript + Vitest + Playwright)
│   ├── src/adapters/                # Live-verified Instagram (feed + Reels) & LinkedIn semantic extractors
│   ├── src/core/                    # Classifier interface, bridge transport, policy & rules
│   ├── src/entrypoints/             # MV3 background service worker, content script & popup UI
│   ├── src/guard/                   # FeedGuard (SPA-safe MutationObserver, display:contents blur, media pause)
│   └── src/overlay/                 # Shadow-DOM blocked card (100% DOM nodes, zero innerHTML)
├── ml/
│   ├── distil-content-guard/        # Primary Distil Labs Qwen3.5-0.8B SLM pipeline & local bridge
│   └── experiments/                 # Parallel post-training variants evaluated on the frozen 168-row suite
│       ├── nutriscore-v2/           # LFM2.5-350M compact perception, 378-row zero-leakage dataset & 4-way benchmark
│       ├── lfm2_12b_user_diet/      # Policy-conditioned counterfactual natural-language User-Diet experiment
│       └── qwen3_06b_multisurface/  # Multi-surface (social + checkout dark patterns + unfair ToS) experiment
├── src/lib/partners/                # Typed partner REST clients (Tavily, Gemini, ClickHouse, Vonage, orchestrator)
├── clickhouse/                      # 3-layer OLAP schema (MergeTree + AggregatingMergeTree MVs + AI traces) & seeder
├── demo-offline/                    # Same-origin offline IG + LinkedIn demo feed (Wi-Fi OFF proof)
└── scripts/                         # Automated verification, partner tests & Aikido pre-flight security gate
```

---

## Partner Technology Integrations (6 Partners)

| Partner | Integration Role | Key Files |
| :--- | :--- | :--- |
| **Distil Labs** *(Primary Track)* | On-device fine-tuned SLMs (`Qwen3.5-0.8B` & `LFM2.5-350M`), synthetic expansion, base-vs-tuned held-out benchmarks | `ml/distil-content-guard/`, `ml/experiments/nutriscore-v2/` |
| **Google DeepMind (Gemini)** | `gemini-decision-1` (`v1beta`, 0 output tokens, calibrated 5-pillar scores & Cloud Teacher) + `gemini-4-hydrogen` (verbatim ToS receipts & multimodal screenshot audit) | `src/lib/partners/gemini.ts` |
| **Tavily** | Visible 3-stage forensic pipeline: `map()` legal URLs → batched `extract()` Markdown → `search(topic:"news")` regulatory incidents | `src/lib/partners/tavily.ts` |
| **ClickHouse** | 3-layer OLAP (`MergeTree` snapshots + `raw → MV → AggregatingMergeTree` hourly rollups + `ai_benchmark_traces`) with parameterized HTTP bindings | `clickhouse/schema.sql`, `src/lib/partners/clickhouse.ts` |
| **Vonage** | Verify v2 SMS 2FA flow + server-signed HMAC-SHA256 unlock tokens for Strict Mental-Health Mode & Maker Claims | `src/lib/partners/vonage.ts` |
| **Aikido Security** | Continuous SAST, SCA, secret scanning & automated local pre-flight gate (`0` `.innerHTML`, strict CORS, SSRF guard, parameterized SQL) | `shared/security.ts`, `scripts/security-gate.ps1` |

---

## Quickstart & Verification

### 1. Environment Setup
Copy `.env.example` to `.env.local` and populate any partner keys you want to test live (`.env.local` is gitignored — never commit secrets):
```bash
cp .env.example .env.local
```

### 2. Run the Chrome Extension (`browser-extension/`)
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
npm run dev       # content filters & local model settings
```

### 3. Run the Local Offline Inference Bridge (`127.0.0.1:8787`)
```bash
pip install -r ml/experiments/nutriscore-v2/requirements.txt
python ml/experiments/nutriscore-v2/serve_local.py
# Same-origin offline demo feed (works with Wi-Fi physically OFF):
# http://127.0.0.1:8787/demo-feed
```

### 4. Run All Automated Checks & Aikido Security Gate
```powershell
powershell -ExecutionPolicy Bypass -File scripts/verify-all.ps1
```
Verifies:
1. Strict zero-leakage dataset audit (`0` schema errors, `0` shared authors, `0` golden 5-gram collisions, max TF-IDF cosine `< 0.65`)
2. Python ML, Local Policy Engine, dual-shape bridge & strict CORS tests
3. Node shared contract, 17-vector SSRF blocklist & strict anonymous telemetry privacy tests
4. Node WP 3 partner client tests (Tavily, Gemini Dual-Engine, ClickHouse, Vonage 2FA, Orchestrator)
5. Frozen 168-row benchmark export (`shared/artifacts/benchmark.json`)
6. Repo-wide Aikido pre-flight static security gate (`0` SAST antipatterns, `0` leaked secrets, `0` tracked weights/envs)

---

## Security & Privacy Guarantees
- **100% On-Device Feed Parsing:** Raw post captions, `img[alt]` descriptions, authors, and personal diet settings never leave `127.0.0.1`.
- **Strict Telemetry Privacy Invariant:** `validateAnonymousTelemetry()` rejects any telemetry payload containing extra fields (`text`, `caption`, `author`, `userId`, etc.).
- **Zero-XSS Overlays:** All extension and demo-feed DOM elements are built with `document.createElement` + `.textContent` inside Shadow DOM (zero `.innerHTML` or `dangerouslySetInnerHTML`).
- **SSRF & SQLi Immunity:** Public domain validation blocks private/loopback/metadata/hex/decimal/userinfo vectors before Tavily calls; ClickHouse queries use strict `param_*` bindings.
