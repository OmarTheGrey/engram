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
supersedes: none
---

**What.** The whole core project, run at 39d86cc86 beside other suites, exited 1: five tests in four files (ablations, projection-verify, guard-deadline, guard-harness) passed their time limits; 6,573 passed.

**Why.** Load. One case is unexplained: the harness's variant test uses SQLite alone, yet took 434 seconds against 34 alone, so a slow Postgres database drop is not its cause.

**Result.** Each file passes whole and alone at its unchanged limits. The ablations' property test on Postgres had passed its 30 seconds in both core runs. It migrated a schema for each case; it now empties one log between cases. Its runs, generators, checks and limit are the same, and on SQLite every case gives the same answers, byte for byte, as before.

**Consequence.** Card GV57 is told of the SQLite case.
