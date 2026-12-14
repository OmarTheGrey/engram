---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC13
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/arms-cost.json
  - research/scripts/arms_cost.py
  - research/results/h1-cost.json
supersedes: none
---

**What.** When the guard baselines were redesigned to read the policy and the items, their token figures were left as a bare classification: 900 input tokens a call at the high estimate, less than the policy text alone.

**Why.** The design changed and the cost inputs that depended on it were not recomputed.

**Result.** E3 was priced at 1.62 to 14.53 where prompts built from the measured sizes give 3.89 to 20.07, and every cap from E3 on was about 5.5 too low.

**Consequence.** `guard_prompt_sizes` builds every guard's and the filter's input from `research/results/h1-cost.json`, and a test holds that a priced call carries at least the policy and its items.
