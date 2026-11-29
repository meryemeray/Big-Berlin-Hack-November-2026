# NutriGuard Unified Incremental Model Training & Release Protocol

This document is the **single team contract** for training, evaluating, and shipping incremental NutriGuard SLM versions (`v0.1 → v0.2 → v0.3 → v0.4 → …`) without duplicate Distil Labs runs or diverging schemas.

---

## 1. Canonical Architecture Decisions (One Family, One Schema, One Bridge)

| Component | Canonical Standard | Why |
| :--- | :--- | :--- |
| **Model family** | **`LiquidAI/LFM2.5-350M`** (LoRA `r=64`, quantized to `~219 MB Q4_K_M` GGUF) | Fits on laptop GPUs, Apple Metal, and mobile NPUs; beats teacher on held-out eval. |
| **Output schema** | **4-key perception-only JSON** (`grade`, `flag`, `sev`, `sub` — ~14 tokens) + `<0.1 ms` deterministic Policy Engine (`policy_engine.py` / `shared/policy.ts`) | Changing Desktop filters, presets, or custom topics re-applies in `<0.1 ms` with zero SLM re-inference. |
| **Images & Reels** | **Offline RapidOCR (`[OCR]: ...`) + offline Whisper (`:8788`, `Spoken in the video: ...` / `[AUDIO]: ...`) → `LFM2.5-350M`** | Reads burned-in meme/scam/countdown text and Reel speech without raw-pixel appearance bias (0% false positives on normal portraits). |
| **Primary local bridge** | **`ml/experiments/nutriscore-v2/serve_local.py`** (Ollama `Q4_K_M`, cross-platform, RapidOCR + Whisper, atomic `~/.nutriguard/active_diet.json`, `/demo-feed`, `/live-log`, sparse-input fast-path) | Identical behavior on macOS, Windows, and Linux. `ml/distil-content-guard/serve_local_mps.py` is an optional PyTorch/Apple Metal fallback defaulting to `distil-lfm2.5-350m` + RapidOCR. |
| **Canonical dataset** | **`ml/experiments/nutriscore-v2/`** (modular seed files in `dataset_sources/` + frozen eval suites) | Every teammate contributes failure cases via PR; all versions are benchmarked apples-to-apples. |

---

## 2. The 5-Step Incremental Iteration Loop (`v0.X → v0.X+1`)

1. **One active training lock per version:**
   - Announce in team chat before starting a Distil Labs job. Only **one** teammate runs Distil Labs for a given version (`v0.X`) so credits and GPU queue slots are never duplicated.
2. **Add failure cases as a modular seed file (never touch frozen evals):**
   - Add new rows in `ml/experiments/nutriscore-v2/dataset_sources/<feature>_seeds.py` using unique IDs (`train-NNN`, `val-NNN`) and unique authors.
   - Keep **all three frozen eval suites untouched**:
     1. 168-row frozen golden + adversarial (`golden_eval.py` + `adversarial_eval.py`)
     2. 30-case `reality_matrix_test.py`
     3. 28-case `messy_real_world_test.py`
   - Run the zero-leakage builder (`build_dataset_v3.py` / `build_dataset_v4.py`) and verify `passed=True`, `schemaErrors=0`, `golden5gram=0`, `stressAuthors=0`, `stress5grams=0`, `maxGoldenCosine < 0.65`.
3. **Train fresh on Distil Labs (dry-run first):**
   - Distil Labs always trains fresh from `LiquidAI/LFM2.5-350M` (no weight-resuming on GGUF/LoRA, avoiding catastrophic forgetting):
     ```bash
     distil dataset create --output json --data ml/experiments/nutriscore-v2/data/distil_upload_vN
     distil dataset generate-synthetic-data-train --dry-run <seed-dataset-id>
     distil dataset generate-synthetic-data-train --output json <seed-dataset-id>
     distil slm create-from-dataset --dry-run <expanded-dataset-id>
     distil slm create-from-dataset --output json <expanded-dataset-id>
     ```
4. **Benchmark apples-to-apples & write `iterations/v0.X.md`:**
   - Export merged weights + quantize `Q4_K_M` GGUF (`eval_lfm25_lora.py --export-merged` + `ollama create`).
   - Run `benchmark.py`, `reality_matrix_test.py`, and `messy_real_world_test.py`.
   - Record before/after numbers, Distil Labs IDs, and teammate upgrade commands in `ml/experiments/nutriscore-v2/iterations/v0.X.md`.
5. **Publish GitHub Release & bump pull scripts:**
   - Upload `Modelfile`, `nutriguard-lfm25-350m-vX-q4_k_m.gguf`, and `nutriguard-lfm25-350m-vX-lora.tar` to `gh release create v0.X-lfm25-350m`.
   - Bump the pinned tag in `scripts/pull-model.sh`, `scripts/pull-model.ps1`, and `desktop-app/src/main/model-downloader.ts` in one PR.

---

## 3. Iteration Ledger

| Version | Status | Dataset (Train / Val / Frozen) | Distil Labs SLM ID | Key Additions | Release Tag |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`v0.1`** | Released | 378 (`150 / 60 / 168`) | `e294f9f3` | IG+LinkedIn 7-class baseline (`94.0%` Macro-F1, `100%` safety recall, `229 MB` Q4_K_M) | `v0.1-lfm25-350m` |
| **`v0.2`** | Released | 446 (`198 / 80 / 168`) | `c3d30a87` | +48 train / +20 val satire/sarcasm/slang, anime homonyms (`Bleach > One Piece`), portraits & sensitive Reels (`219 MB` Q4_K_M) | `v0.2-lfm25-350m` |
| **`v0.3`** | Training | 486 (`228 / 90 / 168`) | `e5b9518e` | +30 train / +10 val messy real-world shitposts (Kermit/Elmo/SpongeBob), deadpan/emoji Reels, Denglish slang (`messy_feed_seeds.py`) | *pending* |
| **`v0.4`** | Training | 508 (`246 / 94 / 168`) | `5973152d` *(from `ff33fea5` → `2f651732`)* | +18 train / +4 val `[OCR]:` image-text fusion (harm + benign), honest DE/EN brand ads (`@somat3886` class), obfuscated leetspeak, Reel `Spoken in the video:` / `[AUDIO]:` transcripts (`ocr_audio_ad_seeds.py` + `build_dataset_v4.py`) | *pending* |

---

## 4. How Teammates Upgrade After Any Release (Zero Retraining)

```bash
# 1. Pull latest main
git checkout main && git pull origin main

# 2. Download the latest official release weights (extracts LoRA + registers Ollama model)
./scripts/pull-model.sh        # macOS / Linux
# or: powershell -ExecutionPolicy Bypass -File scripts/pull-model.ps1

# 3. Rebuild the Chrome extension (then click Reload in chrome://extensions + refresh IG/LinkedIn)
npm --prefix browser-extension run build

# 4. Run the canonical cross-platform bridge (with RapidOCR + optional Whisper :8788):
ENABLE_OCR=1 python ml/experiments/nutriscore-v2/serve_local.py
# Or on Apple Silicon without Ollama (defaults to LFM2.5-350M + RapidOCR):
uv run ml/distil-content-guard/serve_local_mps.py
```
