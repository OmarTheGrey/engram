---
date: 2026-12-14
author: claude-orchestrator
type: change
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/open-loop.ts
  - packages/core/bench/guard.ts
  - research/scripts/perf_budget.py
  - research/configs/guard-workload.json
  - packages/core/test/bench/guard-harness.test.ts
  - research/tests/test_perf_budget.py
supersedes: none
---

**What.** The third fix pass closes its four findings: (1) overload checked until nothing is in flight, an abandoned request in a run not overloaded making the cell missed; (2) the burner tests on each burner's own process time, by pid; (3) a new part's identity folded with every earlier part's, the backends' settings and the Postgres helper compared, the head commit recorded only; (4) others' load from Windows' own process list, no WMI host, no process set aside. Also: the limits marked proposed, the idle calibration as the run's first step and a command, the torn-line message corrected.

**Why.** The third independent review of 2026-12-14.

**Result.** Pilot-run code edited: none. Registered bytes: `make perf-budget` reproduces the committed result.

**Consequence.** No measured table yet.
