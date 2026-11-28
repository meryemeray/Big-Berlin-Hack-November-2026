# Parallel Post-Training Experiments Guide

All teammates share the **exact same frozen evaluation suite** (`ml/distil-content-guard/data/frozen_eval/`) so every fine-tuned model can be compared apples-to-apples via `benchmark.py`.

## Experiment Slots
1. `lfm2_350m_compact/` — **Primary Bet:** `LFM2-350M` on 150 compact perception seeds (`{"grade","flag","sev","sub"}`).
2. `qwen3_06b_nothink/` — **Multilingual & Schema Ablation:** `Qwen3-0.6B` with thinking disabled (`/no_think` + `"think": false`) tested for German/Denglish lift.
3. `lfm2_12b_user_diet/` — **Personal Diet Conditioning:** `LFM2-1.2B` conditioned on live natural-language `USER_DIET` instructions with counterfactual pairs.
4. `qwen3_06b_multisurface/` — **Unified Micro+Macro:** `Qwen3-0.6B` trained across social posts + checkout dark patterns + `unfair_tos` clauses.

## How to Register & Compare a Finished Run
1. Download merged GGUF from Distil Labs (`distil model download <id>`) — keep weights out of git (`*.gguf` is gitignored).
2. Import into Ollama (`ollama create nutriguard-<variant> -f Modelfile`) or start `llama-server`.
3. Add or verify your profile in `ml/distil-content-guard/models/registry.yaml`.
4. Run:
   ```bash
   python ml/distil-content-guard/benchmark.py --models regex heuristic-dev base-qwen3-0.6b distil-lfm2-350m-v1
   ```
5. Save your experiment notes and `benchmark_<variant>.json` in your experiment subfolder.
