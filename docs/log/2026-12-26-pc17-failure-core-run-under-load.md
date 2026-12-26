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

**What.** The whole core project, run at 4bc511213 beside other cards' suites, exited 1: nine files failed one test each, 6,525 passed.

**Why.** No failure was of behaviour. Two tests passed their 30-second limit (ablations, secrets). Six met a Postgres that gave no answer within 35 seconds (keys, cross-handle-review, content-kind, guard, rollup, delegation); the four property failures shrank to nothing. One NTFS event 157, at 07:25 (WinMemoryClean held the volume for 55 seconds), may explain some of these eight, not guard-harness, whose DROP DATABASE was cancelled after 300 seconds: cards GV55 and GV11 met the same later, with no event logged.

**Result.** Each of the nine files passes alone at its unchanged limits. `make test-invariants`, with the four property files, exits 0 at the same commit.

**Consequence.** No limit was raised and no test changed. Card GV55 fixes the Postgres worker's wake race; card GV57 will hold the slow drop.
