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
supersedes: none
---

**What.** A judged cell could say met with no calibration recorded and under limits never confirmed: `verdict_of` never read the calibration, which `calibration_of` only reported. Each run's quiet was a flag fixed at measurement against the proposed limits, and those limits sat inside the workload file's hash, so confirming them would have refused every table already measured and forced a new measurement.

**Why.** The third fix pass made the calibration a field of the table and a promise in prose, not a condition of the verdict.

**Result.** Met now needs the table's own calibration and limits confirmed from it; otherwise the strongest verdict is within the target, limits not confirmed, the percentiles still given. Quiet is recomputed from each run's and probe's recorded figures. Eight tests failed before the fix and pass after it.

**Consequence.** Closed in the fourth fix pass.
