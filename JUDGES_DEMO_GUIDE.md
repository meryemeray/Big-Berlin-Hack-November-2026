# NutriLabel × NutriGuard — Judges Demo Guide

> **Big Berlin Hack 2026** · Primary Track: **Going Offline by Distil Labs** · +5 Partner Side Challenges (**Google DeepMind Gemini**, **Tavily**, **ClickHouse**, **Vonage**, **Aikido Security**)

NutriLabel × NutriGuard puts a European-style **Content Nutri-Score (A–E)** directly on every Instagram and LinkedIn post **100% offline on-device** (`229 MB` quantized Distil Labs `LFM2.5-350M`, **0 bytes sent to cloud**), paired with a public **Macro Platform Claims-vs.-Reality Index**.

---

## 1. One-Command Local Model Setup (< 60 Seconds)

Download our post-trained Distil Labs `LFM2.5-350M` GGUF (`229 MB` Q4_K_M) and register it in local Ollama as `nutriguard-lfm2-350m-v1`:

**macOS / Linux / WSL2:**
```bash
./scripts/pull-model.sh
```

**Windows (PowerShell):**
```powershell
powershell -ExecutionPolicy Bypass -File scripts/pull-model.ps1
```

**Start the loopback-only local bridge (`http://127.0.0.1:8787`):**
```bash
# macOS / Linux
NUTRIGUARD_MODEL=distil-lfm2-350m-v1 python ml/experiments/nutriscore-v2/serve_local.py
```
```powershell
# Windows (PowerShell)
$env:NUTRIGUARD_MODEL = "distil-lfm2-350m-v1"; python ml/experiments/nutriscore-v2/serve_local.py
```

**Open the Offline 3-Tab Judge Cockpit:**
- Same-origin via bridge: `http://127.0.0.1:8787/demo-feed`
- Direct zero-server fallback (even before Python starts): open [demo-offline/demo-feed.html](demo-offline/demo-feed.html) directly in any browser.

---

## 2. 3-Minute Live Demo Script (With Airplane-Mode Proof)

### `0:00 – 0:30` · The Hook & The "Turn Wi-Fi OFF" Moment
1. Open the 3-Tab Judge Cockpit (`http://127.0.0.1:8787/demo-feed`) on **Tab 1 — Live Offline Feed**.
2. **Physically toggle Wi-Fi OFF / Airplane Mode on stage.** Point to the header status pill switching live to **`AIRPLANE MODE · 0 bytes cloud`** alongside **`distil-lfm2-350m-v1 · 229 MB · 0 bytes cloud`**.
3. Explain: *"Every European snack has a Nutri-Score A–E, yet toxic crypto scams, pro-ED thinspo, and political ragebait hit users' feeds unfiltered. Sending private feeds to cloud LLMs breaks privacy and dies offline — so we distilled a 229 MB model that runs strictly on `127.0.0.1`."*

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
5. *(Optional 15 s)* Show the live **Chrome Extension** ([browser-extension/](browser-extension/)) frosted-glass Shadow DOM overlay and **Electron Desktop Companion** ([desktop-app/](desktop-app/)).

### `1:25 – 2:15` · Distil Labs Benchmark Proof (Tab 2)
1. Click **Tab 2 — Distil Labs Benchmark Proof**.
2. Highlight the frozen 168-row zero-leakage GPU benchmark (`120 golden + 48 adversarial`, evaluated unconstrained with zero JSON grammar forcing):
   - Untuned `base-lfm2-350m` (`229 MB`): **`7.3%` Macro-F1 · `0.0%` Safety Recall · `0.6%` JSON**
   - Distil Labs **`distil-lfm2-350m-v1`** (`229 MB`): **`94.0%` Macro-F1 (`+86.7 pts`) · `97.5%` Golden Acc · `100.0%` Safety Recall · `99.4%` Unconstrained JSON**
   - Adversarial highlights: **`100%`** prompt-injection-in-post, **`100%`** German/Denglish, **`100%`** image-alt-only memes, **`0%`** think-tag leakage.
3. Point to the **3-Option Media Latency Chart**: **RapidOCR Hybrid (`477 ms`)** vs. **Local Moondream VLM (`18.1 s`)** — **`38×` faster** with zero portrait bias, paired with offline `faster-whisper` audio transcription ([ml/speech-to-text/](ml/speech-to-text/)).

### `2:15 – 3:00` · Macro Claims-vs.-Reality Index & 6 Partner Tracks (Tab 3)
1. Click **Tab 3 — Macro Claims-vs.-Reality Index**.
2. Show the four Platform Nutri-Score cards (**Instagram `C → D`**, **LinkedIn `C → C`**, **TikTok `D → E`**, **Bluesky `A → A`**) contrasting **ToS Policy Claims** (discovered by **Tavily** `map → extract → news` and scored by **Google DeepMind** `gemini-decision-1` + `gemini-4-hydrogen` verbatim citations) against **Anonymous On-Device Reality** (aggregated in **ClickHouse** `AggregatingMergeTree` MVs with strict privacy enforcement — zero raw text ever uploaded).
3. Trigger the **Vonage Verify v2** 4-step 2FA lock (`Trigger → SMS OTP 4829 → Verified → HMAC-SHA256 unlock token`) protecting Strict Mental-Health Mode, and close on **Aikido Security: `0` vulnerabilities**.

---

## 3. Six-Partner Judging Rubric Map

| Partner Track | Judging Focus & Proof | Implementation Files | Automated Tests / Verification |
| :--- | :--- | :--- | :--- |
| **Distil Labs** *(Primary Track)* | Fine-tuned `LFM2.5-350M` (`229 MB`, `7.3% → 94.0%` Macro-F1, `100%` Safety Recall, `99.4%` JSON) + `Qwen3.5-0.8B` (`38.5% → 92.7%` Judge); 378-row zero-leakage dataset; 168-row frozen eval; RapidOCR (`477 ms`) vs VLM (`18.1 s`) | [ml/experiments/nutriscore-v2/serve_local.py](ml/experiments/nutriscore-v2/serve_local.py), [ml/experiments/nutriscore-v2/benchmark.py](ml/experiments/nutriscore-v2/benchmark.py), [ml/experiments/nutriscore-v2/run-log.md](ml/experiments/nutriscore-v2/run-log.md), [ml/experiments/nutriscore-v2/trial_media_options.py](ml/experiments/nutriscore-v2/trial_media_options.py), [ml/distil-content-guard/serve_local.py](ml/distil-content-guard/serve_local.py), [shared/artifacts/benchmark.json](shared/artifacts/benchmark.json) | `python -m unittest discover -s ml/experiments/nutriscore-v2/tests -v` · [ml/experiments/nutriscore-v2/tests/test_suite.py](ml/experiments/nutriscore-v2/tests/test_suite.py) |
| **Google DeepMind (Gemini)** | Dual-Engine live core path: `gemini-decision-1` (`v1beta/decisions`, 0 output tokens, calibrated 5-pillar scores & probabilities) + `gemini-4-hydrogen` (`v1beta/interactions`, `response_format` JSON, verbatim ToS quotes & multimodal screenshot dark-pattern audit) | [src/lib/partners/gemini.ts](src/lib/partners/gemini.ts), [src/lib/partners/orchestrator.ts](src/lib/partners/orchestrator.ts) | `node --test scripts/test-partners.mjs` · [scripts/test-partners.mjs](scripts/test-partners.mjs) |
| **Tavily** | Visible 3-stage legal forensic pipeline: `map()` legal URL discovery → batched `extract()` clean Markdown → `search(topic: "news")` regulatory incidents, guarded by public-domain SSRF validation | [src/lib/partners/tavily.ts](src/lib/partners/tavily.ts), [shared/security.ts](shared/security.ts) | `node --test scripts/test-partners.mjs` · [scripts/test-partners.mjs](scripts/test-partners.mjs) |
| **ClickHouse** | 3-layer real-time OLAP schema (`MergeTree` snapshots + `raw → Materialized View → AggregatingMergeTree` hourly rollups + `ai_benchmark_traces`), parameterized `param_*` HTTP bindings, `async_insert=1`, strict privacy rejection | [clickhouse/schema.sql](clickhouse/schema.sql), [clickhouse/seed_telemetry.py](clickhouse/seed_telemetry.py), [src/lib/partners/clickhouse.ts](src/lib/partners/clickhouse.ts) | `node --test scripts/test-partners.mjs` · [scripts/test-partners.mjs](scripts/test-partners.mjs) |
| **Vonage** | Complete 4-step Verify v2 SMS 2FA flow (Trigger → Delivery → Verification → Access Granted/Denied) + tamper-proof HMAC-SHA256 unlock tokens for Strict Mental-Health Mode & Maker Claims | [src/lib/partners/vonage.ts](src/lib/partners/vonage.ts) | `node --test scripts/test-partners.mjs` · [scripts/test-partners.mjs](scripts/test-partners.mjs) |
| **Aikido Security** | **0 vulnerabilities**: zero `.innerHTML`/`eval` across extension, desktop app & offline demo; 17-vector SSRF guard; strict telemetry privacy invariant; parameterized SQL; loopback-only bind (`127.0.0.1`); strict CORS allowlist | [shared/security.ts](shared/security.ts), [scripts/security-gate.ps1](scripts/security-gate.ps1), [browser-extension/src/overlay/h.ts](browser-extension/src/overlay/h.ts), [desktop-app/src/main/security.ts](desktop-app/src/main/security.ts) | `powershell -ExecutionPolicy Bypass -File scripts/security-gate.ps1` · `node --test scripts/test-shared.mjs` · `node --test scripts/test-demo.mjs` |

---

## 4. Consumer Deployment Summary (100% Offline Across PC & Phone)

Distilling down to **`350M` parameters (`229 MB` Q4_K_M)** makes zero-cloud consumer deployment practical on everyday hardware:

| Surface | Architecture | Why It Works Offline | Repo Reference |
| :--- | :--- | :--- | :--- |
| **PC — 1-Click Chrome Extension** | Manifest V3 extension + Offscreen Document running quantized `LFM2.5-350M` via **WebGPU / ONNX Runtime Web** cached once in `IndexedDB` | Zero external installer; Shadow DOM frosted-glass blur & Destroy toggle survive Instagram/LinkedIn SPA re-renders | [browser-extension/README.md](browser-extension/README.md), [browser-extension/src/guard/](browser-extension/src/guard/) |
| **PC — Cross-Platform Desktop Companion** | Signed **Electron** app (`.exe` / `.dmg` / `.AppImage`) bundling `llama-server` + `LFM2.5-350M` + RapidOCR / `faster-whisper` ONNX | Multi-browser local bridge over `127.0.0.1`, unified Digital Diet filter profiles, model switcher & cache control | [desktop-app/README.md](desktop-app/README.md), [ml/speech-to-text/README.md](ml/speech-to-text/README.md) |
| **Android — Native App Shield** | Native Kotlin app bundling `229 MB` GGUF via **ExecuTorch / `llama.cpp` JNI** (Hexagon/Mali NPU) + `AccessibilityService` + `SYSTEM_ALERT_WINDOW` | Reads feed semantics & blurs/removes flagged cards directly inside native Instagram, TikTok, and LinkedIn apps without root | [shared/policy.ts](shared/policy.ts), [shared/schemas/verdict.schema.json](shared/schemas/verdict.schema.json) |
| **iOS — Safari Extension + App Group** | Companion app running `LFM2.5-350M` on **Apple Neural Engine (CoreML / MLX)** shared via App Group + Safari Web Extension + `FamilyControls` / `ManagedSettings` | Sub-second ANE inference with OS-enforced Strict Kids / ED Recovery locking | [shared/contracts.ts](shared/contracts.ts), [shared/policy.ts](shared/policy.ts) |

---

## 5. Full Verification Commands

Run every automated test suite and security gate locally in seconds:

```bash
# Demo offline-purity, zero-XSS, fixture & doc-link suite
node --test scripts/test-demo.mjs

# Partner integrations (Tavily, Gemini Dual-Engine, ClickHouse, Vonage 2FA, Orchestrator)
node --test scripts/test-partners.mjs

# Shared policy engine, 17-vector SSRF guard & telemetry privacy gate
node --test scripts/test-shared.mjs

# Python ML, dataset audit, policy engine & bridge suite
python -m unittest discover -s ml/experiments/nutriscore-v2/tests -v
```

```powershell
# Aikido pre-flight static security gate (0 vulnerabilities)
powershell -ExecutionPolicy Bypass -File scripts/security-gate.ps1

# All-in-one verification runner
powershell -ExecutionPolicy Bypass -File scripts/verify-all.ps1
```
