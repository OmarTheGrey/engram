---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV47
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/configs/judge-check.json
  - packages/runner/src/interim.ts
  - docs/tasks/PC19.md
supersedes: none
---

**What.** Two facts the review raised. The census reads only H1's GateMem arm, `pilot-h1-gatemem`, not `pilot-h1-gatemem-seeds`, the slice of extra M1 seeds. E7 draws from "H1's replies on M1", and the arm is the registered primary set at its registered seeds; the slice is a variance check on a subset, which would weight its checkpoints twice. And `make interim` delegates to run.ts but refuses a live interim run of any benchmark outside `SESSION_BENCHMARKS`, so an interim copy of E7 would be refused live today although the judge check is journaled.

**Why.** The first is a reading of E7; the second is card PC12's line, drawn before GV47.

**Result.** The census stays on the arm. The interim dispatch is left to card PC19, which writes E7's interim copy: it adds `judge-check` to the journaled benchmarks and checks the request meter reaches the second judge.

**Consequence.** PC19's Steps name it.
