# NutriGuard On-Device SLM & Local Bridge (WP 1)

100% offline social media Content Nutri-Score (A–E) classifier, zero-leakage dataset pipeline, local HTTP bridge (`127.0.0.1:8787`), and 4-way benchmark harness.

## 1. Quickstart: Run Local Bridge Right Now (Unblocks Extension & UI)

```bash
pip install -r ml/distil-content-guard/requirements.txt
python ml/distil-content-guard/serve_local.py
```

- Health check: `GET http://127.0.0.1:8787/health`
- Classify post: `POST http://127.0.0.1:8787/classify`
- Diet presets: `GET http://127.0.0.1:8787/presets`
- Live A/B model swap: `POST http://127.0.0.1:8787/admin/model` with `{"modelId":"distil-lfm2-350m-v1"}`

## 2. Dataset Compilation & Zero-Leakage Audit (378 Rows)

```bash
python ml/distil-content-guard/build_dataset.py --strict
# If hackathon.md expects question/answer keys instead of OpenAI messages:
python ml/distil-content-guard/build_dataset.py --format qa --strict
```

- `data/distil_upload/train.jsonl` — **150 seeds** (upload to Distil Labs)
- `data/distil_upload/test.jsonl` — **60 val rows** (upload for Distil Labs teacher evaluation)
- `data/frozen_eval/test_golden.jsonl` — **120 strictly local frozen golden tests** (NEVER upload!)
- `data/frozen_eval/test_adversarial.jsonl` — **48 strictly local adversarial tests** (leetspeak, German/Denglish, meta-mention hard negatives, `IMAGE_ALT`-only memes, sparse Reels, prompt-injection-inside-post)

## 3. Distil Labs Post-Training Workflow (Use WSL2 on Windows or macOS/Linux)

> Note: The Distil Labs CLI is Unix-only. Run these inside WSL2 or on macOS/Linux after confirming exact command flags in `hackathon.md` from `#distil-labs`.

```bash
curl -fsSL https://cli-assets.distillabs.ai/install.sh | sh
distil login
distil model create nutriguard-lfm2-350m
distil model upload-data <model-id> --data ./ml/distil-content-guard/data/distil_upload
distil model run-teacher-evaluation <model-id>   # Gate: verify teacher >= 85% before training!
distil model run-training <model-id>
distil model download <model-id>                 # Keep .gguf weights out of git!
```

Load merged GGUF into Ollama (`ollama create nutriguard-lfm2-350m-v1 -f Modelfile`) or `llama-server`, then switch active model via `NUTRIGUARD_MODEL=distil-lfm2-350m-v1` or `POST /admin/model`.

## 4. Run 4-Way Benchmark & QA Gates

```bash
# Baseline check (runs offline in <1s):
python ml/distil-content-guard/benchmark.py --models regex heuristic-dev

# Full 4-way comparison once Distil Labs weights land:
python ml/distil-content-guard/benchmark.py \
  --models regex base-qwen3-0.6b distil-lfm2-350m-v1 distil-qwen3-0.6b-v1 gemini-decision-1 \
  --assert-gates
```

Results export automatically to `shared/artifacts/benchmark.json` for the `/benchmark` UI and ClickHouse `ai_benchmark_traces`.
