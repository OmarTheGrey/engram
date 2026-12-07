---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: PC10
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - research/configs/openrouter-endpoints/2026-12-01/deepseek_deepseek-v4-pro-0813.json
supersedes: none
---

**What.** V4 Pro's recorded price at `wafer/us` no longer matches any listing: 0.111 input and 4.44 output, against 4.3 output on 2026-12-01 and 1.00 input on 2026-12-05.

**Why.** Found while building the price check, which compares the recorded price with the live one.

**Result.** A live run on V4 Pro would now be refused by the check before its first call. Since M1 is Flash, no config pins V4 Pro any more; its entry stays as the record, and the existing spend-cap tests that use it read a saved listing at the recorded price (`ENGRAM_PRICE_LISTINGS`).

**Consequence.** None for the pilots; a run on V4 Pro would need its record updated first.
