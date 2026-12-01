---
date: 2026-12-01
author: claude-agent
type: change
card: PC2
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - research/tests/test_run_limits.py
  - "uv run pytest research/tests/test_run_limits.py"
supersedes: docs/log/2026-12-01-pc2-finding-spend-ratios-for-x22-final.md
---

**What.** After merging X22 (#184), the pilot models' entries went into `research/configs/spend-ratios.json` in the shape of `docs/log/2026-12-01-x22-finding-what-pc2-adds.md`: the judge Terra at `openai` (catalogue from `custom-models.json`), B1 GPT-5.4 at `openai`, Muse Spark 1.3 at `google-vertex/global`, and the free F1 Nemotron 3 Ultra at `nvidia` and F2 Gemma 4 31B at `google-ai-studio`.

**Why.** X22's cap refuses a model it has no ratio for; the pilots call these six.

**Result.** Prices come from the 2026-12-01 listing; ratios are 1, 1, 1 for the paid four parts and 0 for the free models, whose catalogue and price are 0. M1 keeps X22's `wafer/us` entry. `test_run_limits.py`: "61 passed".

**Consequence.** Every pilot model is priced under the cap.
