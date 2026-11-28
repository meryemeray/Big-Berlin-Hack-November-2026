# NutriGuard — Distil Labs Local Content Classifier (WP 1)

> **Canonical Unified Local Bridge:** To share Desktop App filters (`PUT /admin/diet`), model hot-swapping, OCR + Reel STT augmentation, and the fine-tuned `LFM2.5-350M` model across all teammates, run **`python ml/experiments/nutriscore-v2/serve_local.py`** (after pulling the post-trained model with `scripts/pull-model.sh` or `scripts/pull-model.ps1`). The standalone scripts in this folder remain for single-model / Apple Silicon MPS vision experiments.

On-device Small Language Model (~350M–600M) post-trained with **Distil Labs** to pre-filter Instagram Web (and any social feed) offline in <100 ms with strict JSON verdicts (`allow` | `warn` | `blur` | `skip`).

## Files in This Folder
- `config.yaml` — Distil Labs student/teacher config (default student: `Qwen3-0.6B`; adjust to any 350M–1B model listed by `distil`)
- `job_description.json` — Exact task specification & rulebook
- `train.jsonl` (+ `train.csv`) — **60** balanced seed examples across all 5 harm/dark-pattern rules + hard-negative benign posts (including caption + Instagram `alt_text` OCR cues)
- `test.jsonl` (+ `test.csv`) — **24** strictly held-out test examples (4 per class, zero overlap) for the required **Fine-Tuned vs. Base Model** benchmark
- `build_dataset.py` — Deterministic dataset generator & schema/leakage validator

---

## Quickstart: Kick Off Your Distil Labs Training Run

### 1. Install Distil CLI & Sign In ($200 free credits, no card)
```bash
curl -fsSL https://cli-assets.distillabs.ai/install.sh | sh
distil login
# (or `distil signup` — you can also sign up at https://app.distillabs.ai/)
```

### 2. Upload Seed Dataset & Start Distillation
Check exact subcommands for your installed CLI version (`distil --help`), then upload this folder:
```bash
cd /Users/mnirwan/.gemini/antigravity/scratch/nutrilabel/ml/distil-content-guard

# Option A (current Distil CLI workflow)
distil seed-dataset create --data .
distil training-dataset create-from-seed-dataset <seed-dataset-id>
distil slm create-from-training-dataset <training-dataset-id>

# Option B (older/model-based CLI workflow, if shown by `distil --help`)
# distil model create nutriguard-slm
# distil model upload-data <model-id> --data .
# distil model run-training <model-id>
```

### 3. Monitor Metrics & Download for Local Execution
```bash
distil slm metrics <slm-id>
distil slm download-predictions <slm-id>
```

Once trained, download the GGUF/model bundle from Distil Labs and load it into **Ollama** (`ollama create nutriguard -f Modelfile`) — then run our local inference bridge (`POST http://localhost:8787/classify`) and benchmark script against the base model!
