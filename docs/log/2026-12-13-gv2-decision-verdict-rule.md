---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/guard-workload.json
  - research/scripts/perf_budget.py
  - research/tests/test_perf_budget.py
supersedes: docs/log/2026-12-13-gv2-decision-sweep-overload-and-statistics.md
---

**What.** A judged cell is missed when a guard or write errored, a run overloaded, the probe's median work exceeds 10 ms or its capacity is below the rate, or a lower interval end exceeds its limit; met only when the median's upper end is at most 10 ms and the p99's at most 50 ms; inconclusive otherwise. "Not judged" is only for a cell a loaded machine could explain. Ten runs of 1,200 guards; 95 percent hierarchical bootstrap intervals.

**Why.** A point estimate from five runs could call a cell met inside noise; a dropped error hid lost write load; a loaded machine cannot explain an overload. The coordinator's decision, on the lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Result.** In the workload file and the card.

**Consequence.** Card GV23's `--slo` reads the same level.
