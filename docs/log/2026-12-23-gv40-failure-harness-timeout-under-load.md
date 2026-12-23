---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV40
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** In the whole `@engram/core` project run, one case of `packages/core/test/bench/guard-harness.test.ts` ("on postgres: per history a seed, a probe and a run") timed out at 300 seconds; 6,057 other cases passed.

**Why.** Machine load: four other agents ran suites on the same machine. Run alone, the file passed, 33 of 33, in 91 seconds. The card does not touch the harness, and the guard without candidates runs the same statements.

**Result.** Recorded as load, not a defect; both runs reported.

**Consequence.** None for the card.
