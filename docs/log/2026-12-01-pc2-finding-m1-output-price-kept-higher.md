---
date: 2026-12-01
author: claude-agent
type: finding
card: PC2
chapter: limitations
pillar: research
hypothesis: H1
evidence:
  - research/configs/spend-ratios.json
  - research/configs/openrouter-endpoints/2026-12-01/deepseek_deepseek-v4-pro-0813.json
  - research/configs/openrouter-endpoints.json
supersedes: none
---

**What.** M1's `wafer/us` output price is 4.3 dollars per million in the 2026-12-01 listing and 4.44 in the 2026-11-26 snapshot. `spend-ratios.json` keeps 4.44 (output ratio 2.242425); the roster has 4.3 (2.171717).

**Why.** X22 keeps the higher of the two, so the cap never counts less than either listing billed; the coordinator asked that it be left so.

**Result.** The cap counts M1's output tokens at about 3 percent above today's listed price. Input (0.111) and cache reads (0.097) agree.

**Consequence.** A reread listing on the day of the pilot settles which price holds; the entry changes in its own PR then.
