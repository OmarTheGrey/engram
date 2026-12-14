---
date: 2026-12-14
author: claude-orchestrator
type: change
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/scripts/perf_budget.py
  - research/configs/guard-quiet-limits.json
  - research/configs/guard-workload.json
  - research/configs/perf-budget.json
  - packages/core/test/bench/guard-harness.test.ts
  - research/tests/test_perf_budget.py
supersedes: none
---

**What.** The fourth fix pass closes its two findings: (1) met needs the table's own calibration and quiet limits confirmed from it, the judging limits in their own file outside the workload's hash, each run's quiet recomputed from its figures; (2) the burner tests compare the sampler with the burner's own CPU time, and the tiny runs are asserted by shape, a stub-server test pinning complete.

**Why.** The fourth independent review of 2026-12-14.

**Result.** The bench folder ran three times in a row here: 64 of 64 each time; the burners read 0.988 and 0.987 cores against their own 0.989 and 0.987 outside, 0.982 and 0.971 against 0.983 and 0.972 in the tree. Pilot-run code edited: none. `make perf-budget` reproduces the committed result.

**Consequence.** No measured table yet.
