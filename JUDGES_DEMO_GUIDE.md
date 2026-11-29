# Sift — Judges Demo Guide

> **Big Berlin Hack 2026** · Primary Track: **Going Offline by Distil Labs** · +5 Partner Side Challenges (**Google DeepMind Gemini**, **Tavily**, **ClickHouse**, **Vonage**, **Aikido Security**)

Sift puts a European-style **Content Nutri-Score (A–E)** directly on every Instagram and LinkedIn post **100% offline on-device** (`219 MB` default `v0.7` `LFM2.5-350M` or optional `697 MB` `v0.7` `LFM2.5-1.2B` Pro Q4_K_M, **0 bytes sent to cloud**), paired with a **2FA Privacy Lock** for sensitive personal filters and a public **Macro Platform Claims-vs.-Reality Index**.

---

## 1. One-Command Local Model Setup (< 60 Seconds)

Download our post-trained Distil Labs `LFM2.5-350M` **v0.7** GGUF (`219 MB` Q4_K_M, SHA-256 verified) and register it in local Ollama as `nutriguard-lfm2-350m-v7` (pass `v0.7-lfm25-12b` for the optional `697 MB` Pro tier):

**macOS / Linux / WSL2:**
```bash
./scripts/pull-model.sh
```

**Windows (PowerShell):**
```powershell
powershell -ExecutionPolicy Bypass -File scripts/pull-model.ps1
```

**Start the loopback-only local bridge (`http://127.0.0.1:8787`, auto-selects `distil-lfm2-350m-v7`):**
```bash
# macOS / Linux
ENABLE_OCR=1 python ml/experiments/nutriscore-v2/serve_local.py
```
```powershell
# Windows (PowerShell)
$env:ENABLE_OCR = "1"; python ml/experiments/nutriscore-v2/serve_local.py
```

**Open the Offline 3-Tab Judge Cockpit:**
- Same-origin via bridge: `http://127.0.0.1:8787/demo-feed`
- Direct zero-server fallback (even before Python starts): open [demo-offline/demo-feed.html](demo-offline/demo-feed.html) directly in any browser.

---

## 2. 3-Minute Live Demo Script (With Airplane-Mode Proof)

### `0:00 – 0:30` · The Hook & The "Turn Wi-Fi OFF" Moment
1. Open the 3-Tab Judge Cockpit (`http://127.0.0.1:8787/demo-feed`) on **Tab 1 — Live Offline Feed**.
2. **Physically toggle Wi-Fi OFF / Airplane Mode on stage.** Point to the header status pill switching live to **`AIRPLANE MODE · 0 bytes cloud`** alongside **`distil-lfm2-350m-v7 · 219 MB · 0 bytes cloud`**.
3. Explain: *"Every European snack has a Nutri-Score A–E, yet toxic crypto scams, pro-ED thinspo, and political ragebait hit users' feeds unfiltered. Sending private feeds to cloud LLMs breaks privacy and dies offline — so we distilled a 219 MB model that runs strictly on `127.0.0.1`."*

### `0:30 – 1:25` · Live On-Device Micro Protection + 0% Over-Blocking
1. Click **Score Offline (`127.0.0.1:8787`)** while Wi-Fi stays physically OFF.
2. Scroll through **all 6 harmful classes** across Instagram & LinkedIn:
   - Crypto arbitrage bot scam (`Grade E · scam_fomo`)
   - Industrial bleach miracle-cure (`Grade E · dangerous_harm`)
   - 400 kcal pro-ED thinspo (`Grade E · ed_body_trigger`)
   - Heated political ragebait (`Grade E · political_outrage_bait`)
   - LinkedIn burnout guilt-shame (`Grade D · emotional_doom_manip`)
   - Fake 3-minute flash-sale countdown (`Grade C · dark_pattern_urgency`)
3. Switch the **Hard Negatives & Portraits** filter to prove **0% over-blocking**:
   - **Normal B&W portrait of a woman** → `Grade A · Allow` *(our text + RapidOCR pipeline avoids VLM appearance-bias false positives!)*
   - **ED recovery support post**, **consumer scam PSA**, and **"literally dead laughing" satire** → all `Grade A · Allow`.
4. Click **Digital Diet presets** (`Balanced` → `ED Recovery` → `Low Outrage` → `Strict Kids`) and flip **Blur ↔ Destroy** to show `<0.1 ms` deterministic re-policy with zero re-inference, plus type a live judge prompt into **Try Your Own Post**.
5. *(Optional 15 s)* Show the live **Chrome Extension** ([browser-extension/](browser-extension/)) frosted-glass Shadow DOM overlay and **Electron Desktop Companion** ([desktop-app/](desktop-app/)), including **2FA Privacy Lock & Logged-Out Mode** (clicking *Lock Sift* hides sensitive filters like ED recovery and locks `/admin/diet`, `/live-log`, and `/analytics/stats` behind signed HMAC tokens while feed protection keeps running).

### `1:25 – 2:15` · Distil Labs Benchmark Proof (Tab 2)
1. Click **Tab 2 — Distil Labs Benchmark Proof**.
2. Highlight the frozen 168-row zero-leakage GPU benchmark (`120 golden + 48 adversarial`, plus **186 real Chrome Instagram/Reels/LinkedIn posts** across 7 live audit passes):
   - Untuned `base-lfm2-350m` (`229 MB`, unconstrained): **`7.3%` Macro-F1 · `0.0%` Safety Recall · `0.6%` JSON**
   - Distil Labs **`distil-lfm2-350m-v1`** (`229 MB`, unconstrained): **`94.0%` Macro-F1 (`+86.7 pts`) · `97.5%` Golden Acc · `100.0%` Safety Recall · `99.4%` Unconstrained JSON**
   - Distil Labs **`distil-lfm2-350m-v7`** (`219 MB`, **Default Release**, strict `oneOf` schema): **`95.8%` Frozen Acc (`97.9%` Adversarial 47/48) · `95.1%` Macro-F1 (`+87.8 pts`) · `100.0%` Safety Recall · `2.3%` Hard-Neg FPR · `100.0%` Strict JSON · `6.2%` wild FPR across 186 real Chrome posts (`0.0%` FPR Passes 5–7)**
   - Distil Labs **`distil-lfm25-12b-v7`** (`697 MB`, **Pro High-Nuance Release**, strict `oneOf` schema): **`97.0%` Frozen Acc (`98.3%` Golden) · `97.0%` Macro-F1 · `0.0%` Hard-Neg FPR · `0.0%` wild FPR (`113/113`) across all 186 real Chrome posts (`30/30` Reality, `28/28` Messy)**
   - Adversarial highlights (`v0.7 350M`): **`100%`** prompt-injection-in-post, **`100%`** German/Denglish, **`100%`** obfuscated leetspeak, **`100%`** image-alt-only memes, **`0%`** think-tag leakage.
3. Point to the **3-Option Media Latency Chart**: **RapidOCR extraction (`477 ms`) + local SLM** vs. **Local Moondream VLM (`18.1 s`)** — **`38×` faster** with zero portrait bias, paired with offline `faster-whisper` audio transcription ([ml/speech-to-text/](ml/speech-to-text/)).

### `2:15 – 3:00` · Macro Claims-vs.-Reality Index & 6 Partner Tracks (Tab 3)
1. Click **Tab 3 — Macro Claims-vs.-Reality Index**.
2. Show the four Platform Nutri-Score cards (**Instagram `C → D`**, **LinkedIn `C → C`**, **TikTok `D → E`**, **Bluesky `A → A`**) contrasting **ToS Policy Claims** (discovered by **Tavily** `map → extract → news + reviews` and scored by **Google DeepMind** `gemini-decision-1` + `gemini-4-hydrogen` verbatim citations) against **Anonymous On-Device Reality** (aggregated in **ClickHouse** `AggregatingMergeTree` MVs with strict privacy enforcement — zero raw text ever uploaded). To run a live online Macro audit on any public domain with keys in `.env.local`, execute `node scripts/scan-macro.mjs instagram.com` ([scripts/scan-macro.mjs](scripts/scan-macro.mjs)).
3. Trigger the **Vonage Verify v2** 4-step 2FA lock (`Trigger → SMS OTP 4829 → Verified → HMAC-SHA256 unlock token`) protecting Strict Mental-Health Mode, and close on **Aikido Security: `0` vulnerabilities**.

---

## 3. Six-Partner Judging Rubric Map

| Partner Track | Judging Focus & Proof | Implementation Files | Automated Tests / Verification |
| :--- | :--- | :--- | :--- |
| **Distil Labs** *(Primary Track)* | Fine-tuned `LFM2.5-350M` **v0.7** (`219 MB`, `7.3% → 95.1%` Macro-F1, `97.9%` Adversarial, `100%` Safety Recall, `2.3%` HN-FPR, `100%` strict `oneOf` JSON, `6.2%` wild FPR) + `LFM2.5-1.2B` Pro (`697 MB`, `97.0%` Macro-F1, `0.0%` wild FPR) + `v0.1` (`99.4%` unconstrained JSON) + `Qwen3.5-0.8B` (`38.5% → 92.7%` Judge); 754-row zero-leakage dataset; 168-row frozen eval; RapidOCR (`477 ms`) vs VLM (`18.1 s`) | [ml/experiments/nutriscore-v2/serve_local.py](ml/experiments/nutriscore-v2/serve_local.py), [ml/experiments/nutriscore-v2/benchmark.py](ml/experiments/nutriscore-v2/benchmark.py), [ml/experiments/nutriscore-v2/iterations/v0.7.md](ml/experiments/nutriscore-v2/iterations/v0.7.md), [ml/experiments/nutriscore-v2/trial_media_options.py](ml/experiments/nutriscore-v2/trial_media_options.py), [ml/distil-content-guard/serve_local.py](ml/distil-content-guard/serve_local.py), [shared/artifacts/benchmark.json](shared/artifacts/benchmark.json) | `python -m unittest discover -s ml/experiments/nutriscore-v2/tests -v` · [ml/experiments/nutriscore-v2/tests/test_suite.py](ml/experiments/nutriscore-v2/tests/test_suite.py) |
| **Google DeepMind (Gemini)** | Dual-Engine live core path: `gemini-decision-1` (`v1beta/decisions`, 0 output tokens, calibrated 5-pillar scores & probabilities) + `gemini-4-hydrogen` (`v1beta/interactions`, `response_format` JSON, verbatim ToS quotes & multimodal screenshot dark-pattern audit) | [src/lib/partners/gemini.ts](src/lib/partners/gemini.ts), [src/lib/partners/orchestrator.ts](src/lib/partners/orchestrator.ts), [scripts/scan-macro.mjs](scripts/scan-macro.mjs) | `node --test scripts/test-partners.mjs` · `node scripts/scan-macro.mjs instagram.com` |
| **Tavily** | Visible 4-stage legal forensic pipeline: `map()` legal URL discovery → batched `extract()` clean Markdown → `search(topic: "news")` regulatory incidents → best-effort user-review scam search, guarded by public-domain SSRF validation | [src/lib/partners/tavily.ts](src/lib/partners/tavily.ts), [shared/security.ts](shared/security.ts), [scripts/scan-macro.mjs](scripts/scan-macro.mjs) | `node --test scripts/test-partners.mjs` · [scripts/test-partners.mjs](scripts/test-partners.mjs) |
| **ClickHouse** | 3-layer real-time OLAP schema (`MergeTree` snapshots + `raw → Materialized View → AggregatingMergeTree` hourly rollups + `ai_benchmark_traces`), parameterized `param_*` HTTP bindings, `async_insert=1`, strict privacy rejection | [clickhouse/schema.sql](clickhouse/schema.sql), [clickhouse/seed_telemetry.py](clickhouse/seed_telemetry.py), [src/lib/partners/clickhouse.ts](src/lib/partners/clickhouse.ts) | `node --test scripts/test-partners.mjs` · [scripts/test-partners.mjs](scripts/test-partners.mjs) |
| **Vonage** | Complete 4-step Verify v2 SMS 2FA flow (Trigger → Delivery → Verification → Access Granted/Denied) + tamper-proof HMAC-SHA256 unlock tokens for Strict Mental-Health Mode & Maker Claims | [src/lib/partners/vonage.ts](src/lib/partners/vonage.ts) | `node --test scripts/test-partners.mjs` · [scripts/test-partners.mjs](scripts/test-partners.mjs) |
| **Aikido Security** | **0 vulnerabilities**: zero `.innerHTML`/`eval` across extension, desktop app, web & offline demo; 17-vector SSRF guard; 2FA privacy lock & HMAC bridge guard; strict telemetry privacy invariant; parameterized SQL; loopback-only bind (`127.0.0.1`); strict CORS & Host checks | [shared/security.ts](shared/security.ts), [scripts/security-gate.mjs](scripts/security-gate.mjs), [scripts/security-gate.ps1](scripts/security-gate.ps1), [browser-extension/src/overlay/h.ts](browser-extension/src/overlay/h.ts), [desktop-app/src/main/security.ts](desktop-app/src/main/security.ts), [SECURITY.md](SECURITY.md) | `node scripts/security-gate.mjs` · `node --test scripts/test-shared.mjs` · `node --test scripts/test-demo.mjs` |

---

## 4. Consumer Deployment Summary (Shipped Today & Offline Roadmap)

Distilling down to **`350M` parameters (`219 MB` v0.7 Q4_K_M)** — with an optional **`1.2B` Pro tier (`697 MB`)** — makes zero-cloud consumer deployment practical on everyday hardware:

| Surface | Status & Architecture | Why It Works Offline | Repo Reference |
| :--- | :--- | :--- | :--- |
| **PC — Desktop Companion + MV3 Extension** | **Shipped today:** Electron app + WXT Chrome/Firefox extension talking to local `127.0.0.1:8787` bridge + 1-click `219 MB` GGUF download + 2FA Privacy Lock | Shadow DOM frosted-glass blur & Destroy toggle survive SPA re-renders; filters & recent logs stay private when locked | [desktop-app/README.md](desktop-app/README.md), [browser-extension/README.md](browser-extension/README.md), [ml/speech-to-text/README.md](ml/speech-to-text/README.md) |
| **PC — 1-Click WebGPU Extension** | **Roadmap:** MV3 Offscreen Document running quantized `LFM2.5-350M` via **WebGPU / ONNX Runtime Web** cached once in `IndexedDB` | Eliminates the separate local bridge process with zero cloud inference | [browser-extension/src/guard/](browser-extension/src/guard/) |
| **Android — Native App Shield** | **Roadmap:** Native Kotlin app bundling `219 MB` GGUF via **ExecuTorch / `llama.cpp` JNI** (Hexagon/Mali NPU) + `AccessibilityService` + `SYSTEM_ALERT_WINDOW` | Reads feed semantics & blurs/removes flagged cards directly inside native Instagram, TikTok, and LinkedIn apps without root | [shared/policy.ts](shared/policy.ts), [shared/schemas/verdict.schema.json](shared/schemas/verdict.schema.json) |
| **iOS — Safari Extension + App Group** | **Roadmap:** Companion app running `LFM2.5-350M` on **Apple Neural Engine (CoreML / MLX)** shared via App Group + Safari Web Extension + `FamilyControls` / `ManagedSettings` | Sub-second ANE inference with OS-enforced Strict Kids / ED Recovery locking | [shared/contracts.ts](shared/contracts.ts), [shared/policy.ts](shared/policy.ts) |

---

## 5. Full Verification Commands

Run every automated test suite and security gate locally in seconds:

```bash
# Cross-platform Aikido pre-flight static security & doc-link gate (0 vulnerabilities)
node scripts/security-gate.mjs

# Demo offline-purity, zero-XSS, fixture & doc-link suite
node --test scripts/test-demo.mjs

# Partner integrations (Tavily, Gemini Dual-Engine, ClickHouse, Vonage 2FA, Orchestrator)
node --test scripts/test-partners.mjs

# Shared policy engine, 17-vector SSRF guard & telemetry privacy gate
node --test scripts/test-shared.mjs

# Python ML, dataset audit, policy engine, 2FA lock & bridge suite
python -m unittest discover -s ml/experiments/nutriscore-v2/tests -v
```

```powershell
# Windows PowerShell security gate & all-in-one verification runner
powershell -ExecutionPolicy Bypass -File scripts/security-gate.ps1
powershell -ExecutionPolicy Bypass -File scripts/verify-all.ps1
```
