---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/guard-workload.json
  - research/configs/perf-budget.json
  - packages/core/bench/guard.ts
  - research/scripts/perf_budget.py
supersedes: none
---

**What.** Two samples. At 20 guards a second, at every size, history and backend (18 cells), ten runs of 1,200 guards, judged, percentiles from 10,000 guards over ten runs. At the sweep's other rates, three runs of 25 seconds of guards, at least 120 a run, percentiles from 360 over three runs, marked "sweep, not judged", never a verdict; below a floor, insufficient.

**Why.** The table is retaken after each trunk card (GV3 to GV8), and most of its 10 to 12 hours were sweep cells that judge nothing (2,400 seconds a cell at 5 a second). A sweep step is now about two and a third minutes at any rate; 30 seconds made it 155. The coordinator's decision of 2026-12-14.

**Result.** The workload file, the protocol and the card state both; the script refuses a workload whose sizes differ from the protocol's.

**Consequence.** The table takes at most about 7.5 hours.
