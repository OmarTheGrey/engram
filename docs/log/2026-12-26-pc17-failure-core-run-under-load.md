---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: PC17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/ablation/ablations.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** The whole core project, run at 4bc511213 beside other cards' suites, exited 1: 9 tests failed in nine files, 6,525 passed.

**Why.** No failure was of behaviour. Two tests passed their 30-second limit (ablations, secrets). Six met a Postgres that gave no answer within 35 seconds (keys, cross-handle-review, content-kind, guard, rollup, delegation), and guard-harness had its database drop cancelled after 300 seconds. The four property failures shrank to nothing. At 07:25 Windows recorded one NTFS event 157: WinMemoryClean held the volume for 55 seconds. Whether it explains every one is not shown.

**Result.** Each of the nine files passes alone at its unchanged limits. `make test-invariants`, which runs the four property files again, exits 0 at the same commit.

**Consequence.** No limit was raised and no test changed. Card GV55 holds a fix for the Postgres worker's wake race.
