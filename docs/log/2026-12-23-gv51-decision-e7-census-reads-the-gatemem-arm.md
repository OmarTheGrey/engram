---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV51
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/configs/judge-check.json
  - docs/log/2026-12-23-gv47-finding-census-arm-and-interim.md
  - docs/tasks/PC19.md
supersedes: none
---

**What.** E7's census reads only H1's GateMem arm, `pilot-h1-gatemem`, and not `pilot-h1-gatemem-seeds`, the slice of extra M1 seeds.

**Why.** E7 draws from "H1's replies on M1". The arm is the registered primary set at its registered seeds; the seeds slice is a variance check on a subset of the same checkpoints, so adding it would count those checkpoints twice and weight the draw towards them. This is a reading of E7, recorded by card GV47 as a finding and stated here as the choice it is.

**Result.** research/configs/judge-check.json names the arm's folder alone; no code changed.

**Consequence.** The interim dispatch the same finding names stays with card PC19, which adds `judge-check` to the journaled benchmarks for E7's interim copy.
