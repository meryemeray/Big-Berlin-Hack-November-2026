# NutriGuard On-Device SLM & Local Bridge (WP 1)

100% offline social media Content Nutri-Score (A–E) classifier (`distil-lfm2-350m-v7` 219 MB Q4_K_M default champion + `distil-lfm25-12b-v7` 697 MB Pro tier), zero-leakage dataset pipeline (`378 → 754` rows across v1–v7), local HTTP bridge (`127.0.0.1:8787`), and benchmark harness.

## 1. Quickstart: Run Local Bridge Right Now (Unblocks Extension & UI)

```bash
pip install -r ml/experiments/nutriscore-v2/requirements.txt
ENABLE_OCR=1 python ml/experiments/nutriscore-v2/serve_local.py
```

- Health check: `GET http://127.0.0.1:8787/health`
- Classify post: `POST http://127.0.0.1:8787/classify`
- Classify a Reel frame: `POST http://127.0.0.1:8787/classify/frame` — the `/classify` body plus
  `frame: {timeSec, image}` (base64 JPEG/PNG/WebP, ≤ 768 KiB, ≤ 4 MP). RapidOCR reads the frame
  locally; no text → `verdict: null`, else the `/classify` answer for caption + `[OCR]: …`.
  Needs `pip install rapidocr_onnxruntime` (the bridge turns OCR on when it finds it); `/health`
  reports `frameAnalysis`.
- Diet presets: `GET http://127.0.0.1:8787/presets`
- Live A/B model swap: `POST http://127.0.0.1:8787/admin/model` with `{"modelId":"distil-lfm2-350m-v7"}` *(or `"distil-lfm25-12b-v7"`; requires `X-NutriGuard-Unlock` when the desktop app is locked or in strict mode)*

## 2. Dataset Compilation & Zero-Leakage Audit (378 v1 → 754 v7 Rows)

```bash
python ml/experiments/nutriscore-v2/build_dataset.py --strict
# Latest v0.7 builder (754 total rows: 428 train / 158 val / 168 frozen):
python ml/experiments/nutriscore-v2/build_dataset_v7.py
```

- `data/distil_upload_v7/train.jsonl` — **428 v7 seeds** (evolved from 150 v1 seeds) uploaded to Distil Labs
- `data/distil_upload_v7/test.jsonl` — **158 v7 val rows** (evolved from 60 v1 val rows) uploaded for Distil Labs teacher evaluation
- `data/frozen_eval/test_golden.jsonl` — **120 strictly local frozen golden tests** (NEVER upload!)
- `data/frozen_eval/test_adversarial.jsonl` — **48 strictly local adversarial tests** (leetspeak, German/Denglish, meta-mention hard negatives, `IMAGE_ALT`-only memes, sparse Reels, prompt-injection-inside-post)

## 3. Distil Labs Post-Training Workflow

See [INCREMENTAL_TRAINING.md](INCREMENTAL_TRAINING.md) and [iterations/v0.7.md](iterations/v0.7.md) for the full team iteration protocol, or pull the latest released weights in one command via `./scripts/pull-model.sh` (`scripts/pull-model.ps1` on Windows).

```bash
curl -fsSL https://cli-assets.distillabs.ai/install.sh | sh
distil login
distil dataset create --output json --data ./ml/experiments/nutriscore-v2/data/distil_upload_v7
```

Load the merged GGUF into Ollama (`ollama create nutriguard-lfm2-350m-v7 -f Modelfile`) or `llama-server`, then switch active model via `NUTRIGUARD_MODEL=distil-lfm2-350m-v7` or `POST /admin/model`.

## 4. Run Benchmark & QA Gates

```bash
# Baseline check (runs offline in <1s):
python ml/experiments/nutriscore-v2/benchmark.py --models regex heuristic-dev

# Full comparison with strict oneOf JSON grammar:
python ml/experiments/nutriscore-v2/benchmark.py \
  --models distil-lfm2-350m-v7 distil-lfm25-12b-v7 \
  --constrained --merge-existing --assert-gates
```

Results export automatically to `shared/artifacts/benchmark.json` for the `/benchmark` UI and ClickHouse `ai_benchmark_traces`.
