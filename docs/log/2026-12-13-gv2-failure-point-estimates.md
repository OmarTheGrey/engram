---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/scripts/perf_budget.py
  - research/configs/guard-workload.json
supersedes: none
---

**What.** The level was judged on point estimates from five runs, with intervals computed and never used, and the rule was unstated.

**Why.** The intervals were added for reporting, not wired to the verdict.

**Result.** Finding 5; the interval rule over ten runs of 1,200, stated in the workload file and the card.

**Consequence.** Closed in the fix pass; no measured table was taken before it.
