# NutriGuard Distil Labs Run Log

- **Project:** NutriLabel × NutriGuard (Instagram Web On-Device Content Pre-Filter)
- **Account:** `nirwanmohit4@gmail.com` (Starting balance: `$350.00`)
- **Backend:** `distil` CLI (`/Users/mnirwan/.local/bin/distil`)
- **Task:** `question-answering` (`output_is_json: true`)
- **Student:** `Qwen3.5-0.8B` (fast on-device SLM)
- **Teacher & Judge (fixed):** `zai.glm-5.3-low-thinking`
- **Seed Data:** 60 train rows + 24 strictly held-out test rows (0 overlap, balanced across 5 harm rules + benign hard negatives)

## Lineage & Ledger

| Step | Entity / Job | ID | Cost | Status / Result |
| :--- | :--- | :--- | :--- | :--- |
| 0 | Seed Dataset Upload | `641f871c-4f54-4543-a811-c56f9737f112` | `$0.00` | `JOB_SUCCESS` (https://app.distillabs.ai/datasets/641f871c-4f54-4543-a811-c56f9737f112) |
| 1 | Teacher Evaluation (`zai.glm-5.3-low-thinking`) | `e3a5400d-7986-46d9-86ce-e6b3d39be67f` | `$0.11` | `JOB_SUCCESS` — Judge **94.8%** (`0.948`), JSON **24/24 (100%)**, Flag **24/24 (100%)**, Action **21/24 (87.5%)** |
| 2 | Synthetic Train Expansion (+433 rows → 493 total, 0 invalid) | `4194f056-fa01-44cf-8983-98e6681d7964` | `$0.86` | `JOB_SUCCESS` (`skip:145, blur:154, warn:81, allow:113`) — https://app.distillabs.ai/datasets/4194f056-fa01-44cf-8983-98e6681d7964 |
| 3 | SLM Fine-Tuning (`Qwen3.5-0.8B`, 4 epochs) | `fd206df0-7899-47f6-9781-bd35c8898c87` | `$0.12` | **`JOB_SUCCESS`** — **Base 38.5% → Tuned 92.7% (+54.2 pts!)**, JSON **24/24 (100%)**, Action **21/24 (87.5%)**, Flag **22/24 (91.7%)** — https://app.distillabs.ai/slms/fd206df0-7899-47f6-9781-bd35c8898c87 |

**Total Spend:** `$1.09` / `$350.00`
