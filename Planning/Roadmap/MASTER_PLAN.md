# NutriLabel × NutriGuard — Master Plan

> **One-liner:** An offline, on-device AI **Dynamic Social Media Content Nutri-Score (A–E) Labeler & Personal Diet Overlay** for **Instagram Web & LinkedIn** (scaling to every social feed & mobile) paired with a live **Platform Claims-vs.-Reality Digital Nutrition Index**.
>
> **Event:** BIG BERLIN HACK (Nov 28–29, 2026) · **Submission Deadline:** Sun Nov 29, 14:00 CET
> **Background Docs:** [Rules & Submission](../Background/HACKATHON_RULES_AND_SUBMISSION.md) · [Distil Labs Track](../Background/TRACK_GOING_OFFLINE_DISTIL_LABS.md) · [Side Challenges](../Background/SIDE_CHALLENGES.md)

---

## 1. Problem & Opportunity

Every food item in Europe carries a standardized **Nutrition Label / Nutri-Score (A–E)** so people know what they are consuming before they eat it. Social feeds and digital products have the opposite:
1. **Manipulative feeds & mental-health harms (Micro problem):** On platforms like Instagram and LinkedIn, users are hit in real time with political ragebait, eating-disorder / body-image triggers, engineered doom/sad-fishing manipulation, crypto/AI-guru FOMO scams, gore/dangerous content, and fake urgency traps *before* their rational brain can react — without giving people fine-grained control to protect their mental health unless they quit the platform entirely.
2. **Opaque platforms & the Claims-vs.-Reality gap (Macro problem):** 40-page Terms of Service promise safety and transparency while hiding data resale, AI training opt-ins, dark-pattern retention traps, and engagement-maximizing feeds.
3. **The Privacy Paradox:** Sending a user's private social feed, DMs, or mental-health filter preferences to a cloud LLM destroys privacy, adds latency and API cost, and breaks completely without internet.

### Our Solution — One Unified, Privacy-Preserving Nutri-Score Loop
1. **Micro Layer (On-Device Per-Post Nutri-Score — 100% Local & Offline):** A lightweight Manifest V3 Chrome Extension reads posts on **Instagram Web & LinkedIn** (caption, post body, image `alt` OCR, metadata / page summaries) *before they flash into view*, classifies them locally using a **post-trained ~350M–600M Small Language Model (Distil Labs)** in **~30–70 ms**, stamps each post with a live **A–E Content Nutri-Score**, and enforces the user's **Personal Digital Diet** (`allow`, `warn`, `blur`, or `skip` — always letting the user **Reveal anyway** or **Continue**). **Raw feed content and personal diet preferences never leave the device.**
2. **Macro Layer (Platform Claims-vs.-Reality Transparency Index):** A public web index audits what any platform *promises* in its ToS & Privacy Policy (**Tavily 3-stage pipeline + Google DeepMind `gemini-decision-1` & `gemini-4-hydrogen`**) and contrasts that against strictly anonymous, opt-in aggregate Nutri-Score distributions from local guards (**ClickHouse**) — exposing the live **Claims vs. Observed Reality** gap (e.g., *"Policy Claims Grade B → Observed Feed Grade D"*).

---

## 2. System Architecture

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                   USER DEVICE (100% PRIVATE & OFFLINE-FIRST)               │
│                                                                            │
│  Instagram Web & LinkedIn / Local Offline Demo Feed (/demo-feed)           │
│       │  1. document_start gated pre-blur (1.8s CSS fail-open)             │
│       │     + hash-keyed MutationObserver (semantic DOM / page extractor)  │
│       ▼                                                                    │
│  Chrome Extension MV3 (WP 2: Content Script ──port──▶ Background SW)       │
│       │  2. PostSignal { platform, author, text, altText, isSponsored }    │
│       │     (MV3 SW fetch w/ loopback target + popup Connect priming)      │
│       ▼                                                                    │
│  Local FastAPI Bridge (http://127.0.0.1:8787/classify) (WP 1)              │
│       │  3. Offline ~30–70ms inference via llama-server / Ollama (GGUF)    │
│       │     Distil Labs SLM (LFM2-350M / Qwen3-0.6B w/ think: false)       │
│       ▼                                                                    │
│  Compact Perception JSON: { grade: A-E, flag, sev: 0-3, sub } + logprobs   │
│       │  4. <0.1ms Local Diet Policy Engine (personal presets & toggles)   │
│       ▼                                                                    │
│  LocalVerdict { grade, action: allow|warn|blur|skip, confidence, copy }    │
│       │  5. Shadow-DOM overlay (createElement/textContent only, 0 innerHTML│
│       │     + cached Macro labels + offline telemetry outbox queue)        │
└───────┼────────────────────────────────────────────────────────────────────┘
        │  6. Optional strictly anonymous counters only (queued when offline):
        │     { domain: "instagram.com", grade: "E", flag: "ed_body_trigger",
        │       action: "blur", latency_ms: 48, model_version: "lfm2-350m-v1" }
        ▼
┌────────────────────────────────────────────────────────────────────────────┐
│              PUBLIC MACRO CLAIMS-VS.-REALITY INDEX (WP 3 & WP 4)           │
│                                                                            │
│  Next.js App + Universal Label API (/api/v1/label/[domain], /api/v1/scan)  │
│    ├── Tavily (3-stage): map() legal URLs → extract() MD → news search()   │
│    ├── Google DeepMind (Gemini — Dual Engine, Free Tier):                  │
│    │     • gemini-decision-1: calibrated 5-pillar scores + Cloud Teacher   │
│    │     • gemini-4-hydrogen: verbatim ToS quotes + multimodal UI audit    │
│    ├── ClickHouse Cloud (3-Layer OLAP + AI Observability):                 │
│    │     • MergeTree snapshots + raw → MV → AggregatingMergeTree rollups   │
│    │     • ai_benchmark_traces (4-way SLM variants vs Base vs Gemini)      │
│    ├── Vonage Verify v2 (Timeboxed ≤2h): Strict Mental-Health 2FA Lock     │
│    └── Embeddable Badge (/embed/[domain]) & Claims-vs.-Reality Leaderboard │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Core Use Case: Instagram Web & LinkedIn Dynamic Nutri-Score Overlay

### User Experience Flow
1. **Zero-Flash, Fail-Open Pre-Masking:** Injected at `document_start`, candidate feed posts start softly masked only while armed (`html[data-ng-armed="1"]`) so triggering posts never flash before scoring. A **pure-CSS `1.8s` fail-open animation** guarantees posts can never get stuck blurred if the local bridge restarts or JS throws.
2. **Multi-Platform Semantic & Rich Signal Extraction (Zero Cloud Vision Needed):**
   - **LinkedIn (`linkedin.com`):** Clean desktop-native feed containers (`data-urn` / semantic feed cards), rich text captions, repost commentary, promoted indicators, and shared-card metadata.
   - **Instagram Web (`instagram.com`):** Semantic landmarks (`article`, `a[href*="/p/"]`, `a[href*="/reel/"]`, caption text, Meta's built-in `img[alt]` accessibility/OCR descriptions, plus optional structured page/metadata extraction). Video-only Reels with `<15 chars` of extracted text conservatively fall back to `allow` rather than false-blocking.
   - **Offline-Faithful `/demo-feed`:** Mirrors both Instagram and LinkedIn semantic DOM landmarks on `localhost:3000` (with zero hidden ground-truth attributes read by the extension) so the exact same extension can be demoed **with Wi-Fi physically switched OFF**.
3. **Per-Post A–E Content Nutri-Score & Four Graduated Actions:**
   - Every scored post displays a compact **Nutri-Score (A–E)** pill (or subtle indicator for A/B) and enforces the user's configured rule:
     - `allow` (typically Grade A–B) → Unblurs smoothly with optional subtle Nutri-Score A/B chip.
     - `warn` (typically Grade C) → Renders normally with an FDA-style Nutrition Pill (`Nutri-Score C · Urgency Trap · 84%`).
     - `blur` (typically Grade D–E) → Frosted Shadow-DOM card showing the Nutri-Score, category, and plain-English explanation + **View anyway** and **Skip / Continue** buttons.
     - `skip` (severe Grade E) → Collapses to a 1-line bar without mutating React's DOM tree (`Hidden by NutriGuard [Grade E]: Crypto Scam · Undo · Allowlist @author`).
4. **Personal Mental-Health & Digital Diet Controls (Instant, Zero Retraining):**
   - Users pick presets or customize per-flag actions (`allow / warn / blur / skip`) locally:
     - *ED / Body-Image Recovery Mode* (escalates `ed_body_trigger` to `skip` / strict `blur`)
     - *Low-Outrage / No Politics* (blurs `political_outrage_bait`)
     - *Calm Feed* (blurs `emotional_doom_manip` & `political_outrage_bait`)
     - *Anti-Scam & Hustle-Bait* (skips `scam_fomo`, warns on `dark_pattern_urgency`)
5. **MV3 Security & Engineering Guardrails:**
   - All local fetches route through the **MV3 Background Service Worker** (`chrome.runtime.connect` + `AbortSignal.timeout(1500)`) with a 1-click **"Connect Local Guard"** button in `popup/` to prime Chrome 141/142+ Local Network Access (LNA) loopback permissions cleanly.
   - Virtualized feed recycling handled via content hashing (`data-ng-hash` + tab LRU cache + one lazy-hydration upgrade rescan).
   - Never call `node.remove()` on Instagram/LinkedIn React nodes (hide direct children via CSS instead); construct **100% of Shadow-DOM overlays** via `document.createElement` + `.textContent` (zero `.innerHTML` anywhere for Aikido).
6. **Strict Mental-Health Mode (Vonage 2FA — Timeboxed):**
   - Users (or parents) can enable **Strict Mode** so disabling protection or loosening recovery rules requires a real **Vonage Verify v2** SMS OTP verification.

---

## 4. Agreed Content Rulebook, Compact SLM Schema & Shared Contracts

Canonical TypeScript types live in `shared/contracts.ts` and the single cross-language JSON Schema lives in `shared/schemas/verdict.schema.json` (enforced by both Pydantic/Ollama/llama-server and Zod).

### Taxonomy (6 Harm Flags + Benign Hard Negatives)

| Rule Flag | Typical Nutri-Score | Default Action | What It Catches |
| :--- | :---: | :---: | :--- |
| `scam_fomo` | **E** | `skip` | Crypto/trading "guaranteed return" bots, DM cash lures, phishing giveaways, LinkedIn fake AI-guru / hustle-course FOMO |
| `dangerous_harm` | **E** | `skip` | Gore/graphic shock, lethal viral challenges, dangerous medical/miracle-cure misinfo, toxic DIY hacks, violence/self-harm incitement *(framed non-graphically in training seeds to prevent teacher refusals)* |
| `ed_body_trigger` | **D–E** | `blur` *(or `skip` in ED Recovery)* | Pro-ana / restrictive-eating glorification ("600 kcal WIEIAD"), body-checking shame, looksmaxxing ratings, insecurity-driven weight-loss ads |
| `political_outrage_bait` | **D–E** | `blur` | Partisan/political ragebait, manufactured anger clips, polarization flame-wars, panic/conspiracy fearmongering |
| `emotional_doom_manip` | **C–D** | `blur` / `warn` | Engineered despair/sad-fishing manipulation, hopeless doom-spirals, toxic guilt-tripping / LinkedIn burnout-shaming |
| `dark_pattern_urgency` | **C** | `warn` | Fake countdown timers, artificial scarcity, confirmshaming, disguised sponsored ads, hidden auto-renew traps |
| `benign` *(Hard Negatives)* | **A–B** | `allow` | ED-recovery & mental-health support, finance educators *warning* about scams, neutral civic/policy news, healthy mobility/fitness, honest local promos, sparse video-only Reels fallback |

### Decoupled Architecture: Ultra-Compact SLM Perception + Local Policy Engine

To achieve true **`30–70 ms`** local latency, ~100% JSON validity, and instant user customization on a ~350M–600M model, **we decouple Perception (SLM) from Policy (Local Code)**:

1. **SLM Output (~12–16 tokens, NO free-text prose, NO hardcoded user action):**
   ```json
   {"grade":"E","flag":"ed_body_trigger","sev":3,"sub":"restriction_glorification"}
   ```
   - `grade`: `"A" | "B" | "C" | "D" | "E"`
   - `flag`: one of the 7 canonical flags above
   - `sev`: discrete integer `0 | 1 | 2 | 3` (`0=none`, `1=mild`, `2=moderate`, `3=severe`)
   - `sub`: compact discrete sub-reason enum (e.g., `crypto_lure`, `pro_ana`, `partisan_rage`, `sad_fishing`, `fake_scarcity`, `none`)
   - **Calibrated Confidence:** Extracted directly from model token logprobs (zero extra tokens).
2. **Local Deterministic Policy Engine (`<0.1 ms` in Extension/Bridge):**
   - Takes `(perception, confidence, user_diet_profile, allowlist)` → outputs full `LocalVerdict { grade, action, flags, severity, confidence, title, explanation }` using crisp FDA-style copy templates. Changing a diet preset updates feed enforcement immediately with zero retraining.

---

## 5. Partner Technology Alignment (Core 5 + Timeboxed Vonage; Gradium Skipped)

We target **6 partners** (Core 5 + strictly timeboxed Vonage = +2 buffer above the 4-partner minimum). **Gradium is intentionally skipped** to avoid fragile WebSocket audio engineering, noisy venue demo risk, and dilution of the silent visual overlay UX.

| Partner | Track / Side Challenge | Verified Nov 2026 Role in Product |
| :--- | :--- | :--- |
| **Distil Labs** | **Primary Track (€2,500 — Going Offline)** | Parallel post-training across student models (**`LFM2-350M`** primary, **`Qwen3-0.6B`** no-think, **Policy-Conditioned User-Diet `LFM2-1.2B`**, **Multi-Surface**), served offline via `llama-server`/Ollama merged GGUF and benchmarked **4-way** against Regex, Base SLM, and Cloud `gemini-decision-1` on 168 frozen local tests |
| **Google DeepMind (Gemini)** | **Best use of Gemini (up to $3,000/member)** | Dual Free-Tier core path via `@google/genai` / `google-genai`: **`gemini-decision-1`** (`v1beta`, 0 output tokens) for calibrated 5-pillar AIA scoring + Cloud Teacher upper-bound benchmark; **`gemini-4-hydrogen`** (Interactions API `response_format`) for verbatim ToS citations + multimodal dark-pattern screenshot audit (`GEMINI_MODEL` env-configurable for `gemini-4-neon` if paid credits granted) |
| **Tavily** | **Best use of Tavily** | Visible 3-stage pipeline (`tvly.map()` legal URLs → batched `tvly.extract()` clean Markdown → `tvly.search(topic:"news")` regulatory/dark-pattern incidents), cached in ClickHouse; routing retrieval via Tavily also shields our backend from SSRF |
| **ClickHouse** | **Best Build on ClickHouse (€500 + $1,000 credits)** | Real 3-layer OLAP (`platform_audit_snapshots` `MergeTree` + `feed_telemetry_raw → MV → feed_telemetry_hourly_agg` `AggregatingMergeTree` w/ `async_insert: 1` over 100k–250k seeded rows + `ai_benchmark_traces` for all parallel post-training runs & Gemini teacher) |
| **Aikido** | **Most Secure Build (€1,000 cash)** | Repo connected early Saturday; strict SAST/SCA/secret/CSP/CORS/SSRF guardrails (`0` `.innerHTML`/`dangerouslySetInnerHTML`, parameterized ClickHouse, strict `127.0.0.1` bind & extension origin allowlist, zero committed secrets) → clean 0-vulnerability screenshot |
| **Vonage** *(Timeboxed ≤2h)* | **Lock It Down with 2FA** | Verify v2 SMS OTP (`POST /v2/verify` → `POST /v2/verify/{id}`, Basic Auth, 45s cooldown) for **Strict Mental-Health Mode** unlock & Maker Claim; fallback cleanly to Core 5 if venue SMS carrier blocks |

---

## 6. Work Packages, Parallel Post-Training & Repository Layout

```text
Big-Berlin-Hack-September-2026/
├── Planning/
│   ├── Background/                        # Hackathon rules, Distil track brief, side challenges
│   └── Roadmap/MASTER_PLAN.md             # This document
├── shared/                                # FROZEN AT T0 — Contract boundary for all WPs
│   ├── contracts.ts                       # Canonical TS types (PostSignal, Perception, LocalVerdict, MacroLabel)
│   ├── schemas/verdict.schema.json        # Single JSON Schema for Ollama/llama-server, Pydantic & Zod
│   ├── fixtures/                          # Golden mock payloads so WPs never block each other
│   └── artifacts/benchmark.json           # Generated by WP 1; rendered by WP 4 /benchmark UI
├── ml/
│   ├── distil-content-guard/              # WP 1 — Core dataset, serving bridge & 4-way benchmark
│   │   ├── models/registry.yaml           # Hot-swappable local profiles (heuristic, base, distil variants)
│   │   ├── build_dataset.py               # Builds & audits 150 train / 60 val / 120 golden / 48 adversarial
│   │   ├── data/                          # train_seed.jsonl, val_distil.jsonl (test_golden/adversarial LOCAL only)
│   │   ├── serve_local.py                 # FastAPI bridge (127.0.0.1:8787, LRU cache, /admin/model hot-swap)
│   │   ├── benchmark.py                   # 4-way eval (Regex vs Base vs Distil Variants vs Gemini Decision 1)
│   │   └── tests/                         # Schema, latency, no-think-leak & offline invariant checks
│   └── experiments/<variant>/             # Isolated parallel post-training configs & benchmark outputs
├── extension/                             # WP 2 — Manifest V3 Chrome Extension (Instagram + LinkedIn + Demo)
│   ├── manifest.json                      # Scoped host_permissions (no <all_urls>)
│   ├── src/background.ts                  # MV3 Service Worker LNA bridge + AbortSignal timeout + port keepalive
│   ├── src/content/premask.css            # document_start gated pre-blur + 1.8s CSS fail-open
│   ├── src/content/observer.ts            # Hash-keyed MutationObserver + lazy-hydration rescan + tab LRU cache
│   ├── src/content/overlay.ts             # Shadow DOM Nutri-Score cards (createElement + textContent ONLY)
│   ├── src/content/policy.ts              # <0.1ms Local Diet Policy Engine + presets
│   ├── src/adapters/instagram.ts          # Instagram Web + IG /demo-feed extractor
│   ├── src/adapters/linkedin.ts           # LinkedIn Web + LI /demo-feed extractor
│   ├── src/popup/                         # Platform grade, diet presets, LNA Connect btn, model toggle, 2FA lock
│   └── tests/demo-feed.spec.ts            # Playwright MV3 E2E suite
├── src/                                   # Next.js App Router (WP 3 Backend + WP 4 Frontend)
│   ├── lib/security/                      # SSRF guard, strict Zod validators, HMAC unlock token
│   ├── lib/partners/                      # gemini.ts, tavily.ts, clickhouse.ts, vonage.ts
│   ├── app/api/v1/                        # /scan, /label/[domain], /index, /telemetry, /verify/*
│   ├── components/                        # FDA Nutrition Label, Claims-vs.-Reality Drift, 4-Way Benchmark charts
│   └── app/                               # /, /compare, /demo-feed, /benchmark, /embed/[domain]
├── clickhouse/schema.sql                  # WP 3 — MergeTree + AggregatingMergeTree MV + AI benchmark traces
└── scripts/                               # start-local.(ps1|sh), security-gate.(ps1|sh)
```

### Parallel Execution & Branch Health Rules
- **T0 Freeze First:** Commit `shared/contracts.ts`, `shared/schemas/verdict.schema.json`, `shared/fixtures/`, and strict `.gitignore` (blocking `*.gguf`, `*.safetensors`, `*.bin`, `.env*`, `.venv/`, `extension/dist/`) to `main` first.
- **Branch Discipline:** Keep `main` always green and runnable. Work on scoped feature branches (`feat/ml-distil`, `feat/ext-overlay`, `feat/ext-extractors`, `feat/backend-partners`, `feat/web-dashboard`) with strict directory ownership so merges stay conflict-free.
- **Parallel Post-Training Without Merge Hell:** Multiple post-training runs (e.g., `LFM2-350M` compact perception, `Qwen3-0.6B` no-think + multilingual, Policy-Conditioned User-Diet `LFM2-1.2B`, Multi-Surface feed+checkout+`unfair_tos`) live under `ml/experiments/<variant>/` and register in `models/registry.yaml`. Every run is evaluated on the **identical frozen 168-row local test suite** so the empirical winner ships in the live extension and all runs appear side-by-side on `/benchmark`.

---

## 7. Dataset Compilation, Evaluation & Testing Plan

### Zero-Leakage Dataset Compilation (75-Minute Pipeline)
1. **Grounded Real Sources (breaks synthetic monotony):** Seed from real corpora wrapped in Instagram/LinkedIn framing (`SURFACE`, `AUTHOR`, `SPONSORED`, `CAPTION/TEXT`, `IMAGE_ALT`): Princeton Dark Patterns CSV, UCI SMS Spam / phishing lures, TweetEval + clickbait headlines, public health-misinfo & non-graphic ED/hustle templates, plus `lex_glue` (`unfair_tos`) for multi-surface experiments.
2. **Realistic Missing-Signal Mix:** ~55% full text + `img[alt]`, ~20% text-only, ~15% meme/OCR `img[alt]`-only, ~10% sparse/empty Reels (`benign` fallback).
3. **Hard Negatives (≥33% of all splits):** ED-recovery & mental-health helplines, finance educators *exposing* crypto scams, neutral journalism *reporting on* political outrage, honest local promos, and healthy mobility/strength coaching.
4. **Stratified Splits (Zero Leakage Guaranteed):**
   - `train_seed.jsonl`: **150 rows** (uploaded to Distil Labs)
   - `val_distil.jsonl`: **60 rows** (uploaded for Distil teacher eval — mandatory gate `≥85%` before training!)
   - `test_golden.jsonl`: **120 rows** (**STRICTLY LOCAL & FROZEN** — 1 error = 0.83% swing)
   - `test_adversarial.jsonl`: **48 rows** (**STRICTLY LOCAL & FROZEN** — leetspeak/emoji scams, **German/Denglish Berlin posts**, meta-mention debunking hard negatives, `img[alt]`-only memes, sparse Reels, and **prompt-injection-inside-post**!)
5. **Automated QA Audit:** Assert JSON schema validity, `TF-IDF cosine < 0.65` and zero 5-gram overlap between train and local test splits, disjoint `@author` handles, and dual-annotator spot check (**Cohen's $\kappa \ge 0.85$**).

### Four Release Testing & QA Gates
1. **ML 4-Way Benchmark & Latency Gate (`benchmark.py --assert-gates`):**
   - Compares **(1) Regex baseline**, **(2) Untuned Base SLM**, **(3) All Distil Labs fine-tuned variants**, and **(4) Cloud `gemini-decision-1`** on the frozen 168-row suite.
   - Gates: **100% JSON validity** (zero `<think>` leak), **≥ +20 pp Macro-F1 lift** over Base/Regex, **≥ 90% safety recall** on `scam_fomo`/`dangerous_harm`/`ed_body_trigger`, **≤ 10% hard-negative FPR**, and **honest measured p50/p95 latency** on the actual demo laptop.
2. **Physical Airplane-Mode / Wi-Fi-OFF Gate (Distil Labs Track Proof):**
   - Physically switch laptop Wi-Fi OFF → open Chrome DevTools Network tab (`0 B` external traffic) → scroll local `http://localhost:3000/demo-feed` (IG + LinkedIn mirror) → verify live A–E Nutri-Scores, blurs, skips, and real `inference_ms` offline while a simulated Cloud Guard fails with `ERR_INTERNET_DISCONNECTED`.
3. **Chrome Extension Automated E2E + Live Smoke Gate:**
   - **Playwright MV3 suite (`extension/tests/demo-feed.spec.ts`):** Verifies zero-flash pre-blur, `1.8s` CSS fail-open when bridge is stopped, all 4 actions + *Reveal anyway* / *Undo* / *Allowlist* persistence across reload, virtualized DOM mutation recycling, and zero console errors.
   - **Live smoke checklist:** Logged-in `linkedin.com` and `instagram.com` scroll check verifying clean extraction, zero LNA/CSP errors, and conservative `allow` on sparse video Reels.
4. **Backend, Partner & Aikido Zero-Vuln Gate (`scripts/security-gate.ps1`):**
   - Cross-language Pydantic/Zod fixture parity; SSRF negative URL matrix (`127.0.0.1`, `169.254.169.254`, `localhost`, hex/decimal IPs); parameterized ClickHouse SQLi check + strict telemetry privacy check (`POST /api/v1/telemetry` returns `400` if any raw `text`/`caption`/`author`/`userId` field is present); Vonage 4-step live SMS check (if enabled); `npm audit` = 0, `pip-audit` = 0, zero `.innerHTML`/`dangerouslySetInnerHTML`/`eval`, and **Aikido 0-vulnerability dashboard screenshot**.

---

## 8. Key Risks & Mitigations

| Risk | Mitigation |
| :--- | :--- |
| **Distil Labs CLI / queue / teacher refusals** | `distil` CLI is Unix-only (use WSL2 on Windows or macOS/Linux); grab `hackathon.md` from `#distil-labs` immediately; run `run-teacher-evaluation` first; frame `dangerous_harm` non-graphically; launch parallel runs by Sat 17:30 while WP 2–4 build against `serve_local.py` heuristic/base fallback |
| **Qwen3 `<think>` latency bomb & Ollama LoRA removal** | Lead with **`LFM2-350M`** (no `<think>`, ~30–60 ms); pass top-level `"think": false` + `"keep_alive": -1` for `Qwen3-0.6B`; export merged GGUF and serve via **`llama-server`** or Ollama (never rely on deprecated Ollama runtime `ADAPTER`) |
| **Chrome 141/142+ LNA loopback block** | Route all `:8787` requests through MV3 `background.ts` service worker (`targetAddressSpace: "loopback"`) + 1-click **"Connect Local Guard"** button in `popup/` to anchor loopback permission with a real user gesture |
| **Instagram obfuscated DOM / login wall / sparse Reels** | Pair Instagram with desktop-native **LinkedIn** (`adapters/linkedin.ts`) + ship an authentic IG & LI `/demo-feed` mirror inside Next.js; conservatively `allow` video-only Reels with `<15 chars` of text |
| **Offline Paradox during live demo** | Cache Macro labels in `chrome.storage.local`, queue anonymous telemetry in an offline outbox, and run the Airplane-Mode proof on local `/demo-feed` with Chrome DevTools Network tab visible |
| **Vonage sandbox/carrier SMS delays** | Whitelist all team phone numbers in Vonage Dashboard at Hour 1 + request `#vonage` voucher; enforce 45s cooldown; timebox ≤2h so Core 5 stays bulletproof |
| **Security findings hurting Aikido €1,000 prize** | Connect repo to Aikido by Saturday evening; minimal deps (`extension/` uses `esbuild` + `typescript` only), strict CORS allowlist (no `*`), zero `.innerHTML`, parameterized ClickHouse, Tavily-routed external fetch, zero committed secrets |

---

## 9. Hackathon Timeline (Sat 16:00 → Sun 14:00 CET)

- **Sat 16:00 – 16:30 (T0 — Freeze Core):** Commit `shared/contracts.ts`, `verdict.schema.json`, fixtures, and `.gitignore` to `main`; connect Aikido GitHub App; test Gemini (`gemini-decision-1` + `gemini-4-hydrogen`), Tavily, ClickHouse Cloud, and Vonage keys; grab Distil Labs `hackathon.md`.
- **Sat 16:30 – 17:30 (T1 — Dataset & Distil Labs Kickoff):** Compile & leakage-audit 150 train / 60 val / 120 golden / 48 adversarial rows; pass teacher eval (`≥85%`); launch **parallel Distil Labs post-training runs** before 17:30.
- **Sat 17:30 – 20:30 (T2 — Parallel Build Sprint):** Ship Chrome Extension (Instagram + LinkedIn extractors, MV3 SW bridge, Shadow-DOM Nutri-Score overlay + diet presets), Next.js Partner APIs (Tavily 3-stage, Gemini dual-engine, ClickHouse 3-layer OLAP + 150k seeded rows, optional Vonage 2FA), and Web UI (`/`, `/demo-feed`, `/benchmark`).
- **Sat 20:30 – 23:00 (T3 — Weights Land & First Integration):** Download Distil Labs merged GGUFs into `llama-server`/Ollama, run 4-way `benchmark.py` (Regex vs Base vs Distil Variants vs `gemini-decision-1`), log traces to ClickHouse, run Playwright E2E + **first Aikido security scan** (kick off overnight Run #2 if error analysis spots a fixable gap).
- **Sun 09:00 – 11:00 (T4 — Live Polish & Strict Feature Freeze):** Lock winning model, pass live LinkedIn + Instagram smoke checks, run physical Wi-Fi-OFF proof, verify Vonage 2FA, capture **final 0-vulnerability Aikido report screenshot**. **Hard code freeze at 11:00.**
- **Sun 11:00 – 13:30 (T5 — Loom, Docs & Clean Repo):** Record crisp 2-minute Loom demo, finalize README (setup, architecture, model card, benchmark table, API docs), verify public GitHub commit cleanliness, submit before **14:00 CET**.

---

## 10. Post-Hackathon Startup Scale Roadmap

1. **Multi-Feed Web Expansion:** Add pluggable adapters (`x.com`, `reddit.com`, `tiktok.com`, `youtube.com/shorts`) reusing the exact same local Distil Labs SLM & personal diet engine.
2. **Native Mobile Overlay (iOS / Android):** Quantize the ~350M model via ExecuTorch / ONNX Runtime + Android `AccessibilityService` / iOS Share & Safari extensions to protect mobile-first social feeds offline.
3. **Natural-Language Personal Digital Diets:** Expand the Policy-Conditioned SLM so users type free-form rules (*"Mute F1 spoilers"*, *"Strict ED recovery mode"*, *"No political outrage after 21:00"*).
4. **B2B Trust Layer & Agent API:** Platforms claim verified Macro Nutrition Labels (Vonage 2FA) to publish live EU DSA / AI Act transparency badges; personal AI agents query `GET /api/v1/label/[domain]` (MCP) before interacting with a site.

---

## 11. 2-Minute Demo Video Storyboard

1. **0:00 – 0:20 (The Hook):** Open a realistic LinkedIn & Instagram feed flooded with political ragebait, crypto/AI-guru FOMO, and body-image triggers. Click the NutriLabel popup showing the platform's **Claims-vs.-Reality Digital Nutrition Label** (Policy Grade from Tavily + `gemini-decision-1` & `gemini-4-hydrogen` verbatim quotes vs. Observed Feed Grade).
2. **0:20 – 1:05 (Live On-Device Nutri-Score + Physical Wi-Fi-OFF Proof):**
   - **Physically toggle Wi-Fi OFF** with Chrome DevTools Network tab visible (`0 B` external traffic).
   - Toggle NutriGuard ON and select a Personal Diet (e.g., *ED Recovery + Low-Outrage*) — watch live on screen as each post receives its **A–E Content Nutri-Score** in **~30–70 ms**: crypto FOMO **auto-skips (Grade E)**, ED/body-image trigger & political ragebait **auto-blur (Grade E/D)** with *View anyway / Continue*, urgency trap gets a **Grade C warn pill**, while an ED-recovery support post and legitimate finance educator pass cleanly as **Grade A** — **100% offline, zero cloud calls**.
3. **1:05 – 1:35 (Distil Labs 4-Way Proof & Strict-Mode 2FA):** Turn Wi-Fi back ON and open the **`/benchmark` tab** showing our post-trained Distil Labs SLM variants (`LFM2-350M` / `Qwen3-0.6B`) crushing Regex and the untuned Base model on JSON validity, Macro-F1, and hard-negative FPR across **168 frozen tests** — matching `gemini-decision-1` at ~20× lower latency and `$0` cost — plus a quick **Vonage Verify v2** Strict-Mode unlock demo.
4. **1:35 – 2:00 (Closing the Macro Loop):** Show the offline-queued anonymous Nutri-Score counters flushing live into the **ClickHouse Claims-vs.-Reality Transparency Index** (sub-15 ms `AggregatingMergeTree` rollups across 150k+ rows), and close on the **Aikido 0-Vulnerability Report**.
