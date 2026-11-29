# NutriGuard On-Device SLM & Local Bridge (WP 1)

100% offline social media Content Nutri-Score (A–E) classifier (`distil-lfm2-350m-v2` 219 MB Q4_K_M / `v1` 229 MB Q4_K_M), zero-leakage dataset pipeline (`378 → 508` rows across v1–v4), local HTTP bridge (`127.0.0.1:8787`), and 4-way benchmark harness.

## 1. Quickstart: Run Local Bridge Right Now (Unblocks Extension & UI)

```bash
pip install -r ml/experiments/nutriscore-v2/requirements.txt
NUTRIGUARD_MODEL=distil-lfm2-350m-v2 python ml/experiments/nutriscore-v2/serve_local.py
```

- Health check: `GET http://127.0.0.1:8787/health`
- Classify post: `POST http://127.0.0.1:8787/classify`
- Diet presets: `GET http://127.0.0.1:8787/presets`
- Live A/B model swap: `POST http://127.0.0.1:8787/admin/model` with `{"modelId":"distil-lfm2-350m-v2"}` *(requires `X-NutriGuard-Unlock` when the desktop app is locked or in strict mode)*

## 2. Dataset Compilation & Zero-Leakage Audit (378 v1 → 508 v4 Rows)

```bash
python ml/experiments/nutriscore-v2/build_dataset.py --strict
# Incremental v2 / v3 / v4 builders (446 / 486 / 508 total rows):
python ml/experiments/nutriscore-v2/build_dataset_v4.py
```

- `data/distil_upload/train.jsonl` — **150 v1 seeds** (`198` v2, `228` v3, `246` v4) uploaded to Distil Labs
- `data/distil_upload/test.jsonl` — **60 v1 val rows** (`80` v2, `90` v3, `94` v4) uploaded for Distil Labs teacher evaluation
- `data/frozen_eval/test_golden.jsonl` — **120 strictly local frozen golden tests** (NEVER upload!)
- `data/frozen_eval/test_adversarial.jsonl` — **48 strictly local adversarial tests** (leetspeak, German/Denglish, meta-mention hard negatives, `IMAGE_ALT`-only memes, sparse Reels, prompt-injection-inside-post)

## 3. Distil Labs Post-Training Workflow

See [INCREMENTAL_TRAINING.md](INCREMENTAL_TRAINING.md) for the full team iteration protocol, or pull the latest released weights in one command via `./scripts/pull-model.sh` (`scripts/pull-model.ps1` on Windows).

```bash
curl -fsSL https://cli-assets.distillabs.ai/install.sh | sh
distil login
distil dataset create --output json --data ./ml/experiments/nutriscore-v2/data/distil_upload
```

Load the merged GGUF into Ollama (`ollama create nutriguard-lfm2-350m-v2 -f Modelfile`) or `llama-server`, then switch active model via `NUTRIGUARD_MODEL=distil-lfm2-350m-v2` or `POST /admin/model`.

## 4. Run 4-Way Benchmark & QA Gates

```bash
# Baseline check (runs offline in <1s):
python ml/experiments/nutriscore-v2/benchmark.py --models regex heuristic-dev

# Full comparison once Distil Labs weights land:
python ml/experiments/nutriscore-v2/benchmark.py \
  --models regex heuristic-dev base-lfm2-350m base-qwen3-0.6b distil-lfm2-350m-v1 distil-lfm2-350m-v2 \
  --assert-gates
```

Results export automatically to `shared/artifacts/benchmark.json` for the `/benchmark` UI and ClickHouse `ai_benchmark_traces`.
