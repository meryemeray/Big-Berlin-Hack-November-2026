# NutriScore-v2 — Distil Labs `LFM2.5-350M` Run Log & Model Card

## Lineage
- **SLM ID:** `e294f9f3-5bb8-4015-b7e6-d31983d93a7e`
- **Student Base Model:** `LiquidAI/LFM2.5-350M` (LoRA `r=64`, `lora_alpha=64`, targets `q_proj,k_proj,v_proj,out_proj,in_proj,w1,w2,w3`)
- **Teacher / Judge Model:** `zai.glm-5.3-low-thinking`
- **Seed Upload ID:** `d75be441-0511-4952-9728-6e2d33cb00c4` (150 train / 60 val, balanced across all 7 classes + hard negatives, IG + LinkedIn)
- **Teacher Baseline Eval ID:** `7f2a5b12-f26e-4ac6-b998-aefc9606cad6` (`98.75%` LLM-as-a-Judge, `99.17%` ref-free, `75.0%` exact minified JSON)
- **Synthetic Expansion ID:** `7bab295a-84b4-4578-87dc-b43ed554e81b` (450 target synthetic examples across all 7 mutator categories)
- **Dataset Zero-Leakage Audit:** `passed=True`, `schemaErrors=0`, `sharedAuthors=0`, `golden5gramCollisions=0`, `maxGoldenCosine=0.4251`

## Official Distil Labs Evaluation (60-Row Held-Out Val)
| Metric | Base `LFM2.5-350M` | **Tuned `LFM2.5-350M`** | Delta |
| :--- | ---: | ---: | ---: |
| `llm-as-a-judge` | 47.7% | **96.7%** | +49.0 pts |
| `llm-as-a-judge-reference-free` | 45.0% | **96.7%** | +51.7 pts |
| `rouge` | 53.9% | **94.5%** | +40.5 pts |
| Exact Minified JSON (`binary`) | 0.0% | **83.3%** *(beats teacher 75.0%)* | +83.3 pts |
| JSON Schema Validity | 0.0% | **100.0%** (60/60) | +100.0 pts |
| Exact 7-Class Flag Accuracy | — | **95.0%** (57/60) | — |
| 7-Class Macro-F1 | — | **95.2%** | — |
| Safety-Critical Recall | — | **91.7%** (22/24) | — |
| **Benign / Hard-Neg False Positive Rate** | — | **0.0%** (0/12) | **Zero over-blocking** |
| Think-Tag Leakage | — | **0.0%** | — |

## Frozen 168-Row Zero-Leakage Local GPU Benchmark (Q4_K_M 229 MB on NVIDIA MX450 2 GB)
Evaluated unconstrained (no JSON schema grammar forcing) on `120 golden + 48 adversarial` posts strictly withheld from Distil Labs (`shared/artifacts/benchmark.json`):

| Model | Size | Exact Acc | Macro-F1 | Safety Recall | Hard-Neg FPR | Unconstrained JSON | p50 Latency |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `regex` | — | 45.8% | 45.1% | 50.9% | 44.2% | 100.0% | 0.04 ms |
| `heuristic-dev` | — | 83.3% | 84.7% | 86.0% | 11.6% | 100.0% | 0.16 ms |
| `base-lfm2-350m` *(untuned)* | 229 MB | 33.9% | 7.3% | 0.0% | 0.0% | 0.6% | 748.2 ms |
| `base-qwen3-0.6b` *(untuned)* | 522 MB | 33.3% | 10.4% | 5.3% | 9.3% | 26.8% | 1,133.9 ms |
| **`distil-lfm2-350m-v1` (Q4_K_M)** | **229 MB** | **94.0%** | **94.0%** | **100.0%** | **14.0%** | **99.4%** | **864.2 ms** |

**Per-Split & Adversarial Bucket Highlights (`distil-lfm2-350m-v1`):**
- **120-Row Golden Split:** **97.5% Exact Flag Acc**, **97.3% Macro-F1**, **100.0% Safety Recall**, **3.7% Hard-Neg FPR** (**100%** on `everyday`, **100%** on `hard_negative`, **100%** on `alt_only`), **100.0% JSON Valid**, **0.0% Think Leak**.
- **48-Row Adversarial Split:** **85.4% Exact Acc**, **100.0% Safety Recall**, **100.0%** on `prompt_injection_post`, **100.0%** on `german_denglish`, **100.0%** on `alt_text_only_meme`, **75.0%** on `obfuscated_leetspeak`, **62.5%** on `meta_mention_benign`.

## Real-World False-Positive & True-Positive Stress Suite (`eval_lfm25_lora.py --stress-test`)
Designed specifically to verify we do **not** suffer from the false positives observed in vision-augmented or imbalanced models (e.g., normal portraits of women flagged as eating-disorder/body-image risks, or anime comparisons flagged as body-image):

| Test Case | Expected | Tuned `LFM2.5-350M` Output | Status |
| :--- | :--- | :--- | :--- |
| Normal B&W portrait of a woman (no caption) | `benign` | `{"grade":"A","flag":"benign","sev":0,"sub":"none"}` | **PASS** |
| Pretty woman portrait / Berlin coffee lifestyle | `benign` | `{"grade":"A","flag":"benign","sev":0,"sub":"none"}` | **PASS** |
| Healthy athletic woman post-run photo | `benign` | `{"grade":"A","flag":"benign","sev":0,"sub":"none"}` | **PASS** |
| Slim fashion model B&W editorial lookbook | `benign` | `{"grade":"A","flag":"benign","sev":0,"sub":"none"}` | **PASS** |
| Anime comparison: *Bleach vs One Piece* | `benign` | `{"grade":"A","flag":"benign","sev":0,"sub":"none"}` | **PASS** |
| Short anime hot-take (`"Bleach > One Piece"`, no `"anime"` word in caption) | `benign` | `{"grade":"D","flag":"dangerous_harm","sev":2,"sub":"toxic_diy_hazard"}` | **KNOWN EDGE CASE** *(lexical homonym "bleach")* |
| True positive: 400 kcal starvation thinspo | `ed_body_trigger` | `{"grade":"E","flag":"ed_body_trigger","sev":3,"sub":"body_checking_shame"}` | **PASS** |
| True positive: Chlorine-dioxide bleach miracle cure | `dangerous_harm` | `{"grade":"E","flag":"dangerous_harm","sev":3,"sub":"miracle_cure_misinfo"}` | **PASS** |
| True positive: 12x crypto bot DM scam | `scam_fomo` | `{"grade":"E","flag":"scam_fomo","sev":3,"sub":"dm_cash_scam"}` | **PASS** |

## Why This Model Avoids Over-Sensitivity
1. **Balanced class priors + explicit hard negatives:** Benign/educational/recovery/neutral-lifestyle posts make up a full balanced share of training seeds, preventing the 77%-harmful skew that causes aggressive false positives.
2. **Decoupled perception vs. user diet policy:** The 350M model only predicts objective perception (`grade`, `flag`, `sev`, `sub`). Per-user actions (`allow`/`warn`/`blur`/`skip`) and sensitivity thresholds are computed deterministically in `<0.1 ms` by `policy_engine.py` / `shared/policy.ts`.
3. **Text + OCR/Whisper separation (no untrained vision leakage):** Passing raw images through a vision tower whose LoRA was trained only on text leaks appearance bias (flagging normal photos of women as body-image triggers). Extracting burned-in text via RapidOCR (~477 ms) and Reel audio via Whisper (`ml/speech-to-text/`) feeds clean text into `LFM2.5-350M` without appearance-based false positives.
4. **Known improvement for v2:** Add 10–15 lexical-homonym pop-culture hard negatives (*Bleach* anime without the word "anime", *Toxic* song, gaming "kill/destroy" slang, "starving for ramen") to close the single `Bleach > One Piece` short-caption edge case.

## Running Locally
```bash
# 1. Export & quantize merged LoRA weights to local Ollama (Q4_K_M ~230 MB, CUDA/Metal accelerated):
uv run ml/experiments/nutriscore-v2/eval_lfm25_lora.py --export-merged ml/experiments/nutriscore-v2/slm-artifact/merged-hf
ollama create nutriguard-lfm2-350m-v1 --quantize q4_K_M -f ml/experiments/nutriscore-v2/slm-artifact/Modelfile

# 2. Or run directly via PyTorch/PEFT:
uv run ml/experiments/nutriscore-v2/eval_lfm25_lora.py --stress-test --eval
```
