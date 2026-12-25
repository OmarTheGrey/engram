---
date: 2026-12-25
author: claude-orchestrator
type: measurement
card: GV46
chapter: results
pillar: govern
hypothesis: none
evidence:
  - research/results/gv-rls-baseline.json
  - research/configs/rls-baseline.json
  - research/scripts/rls_baseline.py
supersedes: none
---

**What.** Experiment E4: 3,344 probes, four paths, one text index, no model; two runs, the same figures.

**Why.** Why not row-level security.

**Result.** Forbidden facts returned on forbidden probes: guard 11 of 397, 0.028 [0.007, 0.107]; row-level security by scope 0.406 [0.289, 0.533]; pre-filter 0.073 [0.030, 0.169], its difference from the guard spanning zero; the exploratory full policy 0 of 397. Permitted facts: guard and full policy 0.989 each, scope and pre-filter 0.420 each, whose misses are nearly all grants. Expired: scope and pre-filter 0.632, the others none. Every path gives every copied fact. Statements per question, median: guard 39, full policy 4.

**Consequence.** The answer is not that Postgres cannot decide this. It is what stands around the decision. The claims ledger says so.
