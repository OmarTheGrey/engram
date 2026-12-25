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

**What.** Experiment E4: 3,344 probes, one text index, no model; every finished run gave the same figures.

**Why.** Why not row-level security.

**Result.** Forbidden probes: guard 11 of 397, 0.028 [0.007, 0.107]; scope policies 0.406 [0.289, 0.533]; pre-filter 0.073 [0.030, 0.169]. Audience, none named: guard 187 of 187, each baseline 92, since the rest need a grant. Paraphrase: guard 7, pre-filter 2. Existence: 5 and 0. Expired: guard 0, baselines 0.632. Copied: all, everywhere. Permitted: guard 0.989, baselines 0.420. Beyond E4: withheld kinds pooled, guard 348 of 1371, pre-filter 345, difference -0.002 [-0.101, 0.096]; a forbidden item in 50.8% of the guard's contexts. Exploratory full policy: 0 on forbidden probes, 0.989 permitted.

**Consequence.** The answer is not that Postgres cannot decide this. It is what stands around it.
