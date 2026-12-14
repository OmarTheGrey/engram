---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/scripts/perf_budget.py
  - research/tests/test_perf_budget.py
  - research/configs/guard-quiet-limits.json
supersedes: none
---

**What.** The fourth verification found two holes in the confirmation of the quiet limits: any existing file passed as the decision entry (limits naming README.md still gave met), and the first calibration record anywhere in the samples counted, though the card says the calibration is the measured run's first step.

**Why.** The fourth fix pass checked that the decision file existed, not what it was, and read the records by kind, losing their order.

**Result.** The decision must be a file in docs/log whose frontmatter type is decision and whose body names the calibration's sha256, which the table prints. A calibration recorded after a seed, probe or run confirms nothing, and the cell's best verdict is within the target, limits not confirmed. Both new tests failed before the fix and pass after it.

**Consequence.** Closed before the merge.
