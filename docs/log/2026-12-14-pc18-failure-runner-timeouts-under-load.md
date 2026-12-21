---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - "pnpm exec vitest run --project @engram/runner --project scripts"
  - packages/runner/test/count.test.ts
  - packages/runner/test/lint-fault-set.test.ts
supersedes: none
---

**What.** In the full runner and scripts run (twice) two subprocess tests failed at about 31 seconds: count.test.ts ("the command refuses a plain run and a recording of it") and lint-fault-set.test.ts ("run.ts counts the experiment's states, and refuses to run it without a named model"); 1,589 others passed.

**Why.** Load: the machine runs several agents at once, and each test spawns `run.ts` under a 30-second limit. Neither touches the converter or the analysis.

**Result.** Run alone, both files pass, 20 of 20 tests in 13.8 seconds.

**Consequence.** None for this card.
