---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/perf-budget.json
  - packages/core/bench/guard.ts
  - docs/decisions/0073-the-govern-plan-revised-after-review.md
supersedes: none
---

**What.** The quiet-machine protocol (`guard.quiet`): before each run and the probe, the CPU busy share over 10 seconds is at most 10 percent and no node process runs but the harness and its ancestors; the harness waits up to 10 minutes for that, then runs and marks the run not quiet. During a run the mean busy share stays at most 25 percent and no other node process is found after it. The reference machine is the one the committed samples' header names; figures are never compared across machines.

**Why.** Card X15's samples were taken at 51 percent load. The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Result.** A cell with a run not quiet is reported so, and the level is not judged on it.

**Consequence.** The table is taken on a quiet machine.
