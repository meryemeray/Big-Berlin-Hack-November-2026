# Parallel Post-Training Experiments Guide

All teammates share the **exact same frozen evaluation suite** (`ml/experiments/nutriscore-v2/data/frozen_eval/`) so every fine-tuned model can be compared apples-to-apples via `benchmark.py`.

## Experiment Slots
1. `nutriscore-v2/` — **Primary Canonical Pipeline:** `LFM2.5-350M` **v0.7** (`219 MB` Q4_K_M default champion) & `LFM2.5-1.2B` **v0.7** Pro (`697 MB`) on compact perception seeds (`{"grade","flag","sev","sub"}`), RapidOCR + Whisper augmentation, and canonical local bridge.
2. `lfm2_12b_user_diet/` — **Personal Diet Conditioning:** `LFM2-1.2B` conditioned on live natural-language `USER_DIET` instructions with counterfactual pairs.
3. `qwen3_06b_multisurface/` — **Unified Micro+Macro:** `Qwen3-0.6B` trained across social posts + checkout dark patterns + `unfair_tos` clauses.

## How to Register & Compare a Finished Run
1. Download merged GGUF from Distil Labs (`distil slm download <id>`) — keep weights out of git (`*.gguf` is gitignored).
2. Import into Ollama (`ollama create nutriguard-<variant> -f Modelfile`) or start `llama-server`.
3. Add or verify your profile in `ml/experiments/nutriscore-v2/models/registry.yaml`.
4. Run:
   ```bash
   python ml/experiments/nutriscore-v2/benchmark.py --models distil-lfm2-350m-v7 distil-lfm25-12b-v7 --constrained --merge-existing
   ```
5. Save your experiment notes and `benchmark_<variant>.json` in your experiment subfolder.
