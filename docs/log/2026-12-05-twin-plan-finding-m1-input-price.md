---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TWIN-PLAN
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints/2026-12-01/deepseek_deepseek-v4-pro-0813.json
  - research/results/h1-pilot-design.json
  - docs/research/twin/07-integration-reopened.md
supersedes: none
---

**What.** M1's input price, like for like, rose about nine times. For the lead; it decides nothing.

**Why.** Seen by the reopened Twin research; confirmed by the wave's independent review.

**Result.** Same model (`deepseek/deepseek-v4-pro-0813`), same endpoint (`wafer/us`, mxfp4): input 0.111 dollars per million tokens in the listing committed on 2026-12-01 (line 1 of the evidence file) against 1.00 on OpenRouter's live listing read on 2026-12-05 (https://openrouter.ai/api/v1/models/deepseek/deepseek-v4-pro-0813/endpoints), 9.01 times; output and cache read unchanged. Inferred by the review from the design's own figures, not from a rerun of `pilot_design.py`: the high estimate moves from 249.86 dollars to at least about 425, most likely about 500, against the 249.87 cap (H1 about 57.7, H2 about 179.8, H3 about 51.0, H5 about 204; H4 does not use M1).

**Consequence.** The pilot budget has not been re-read.
