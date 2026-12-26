---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: PC17
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - packages/core/test/ablation/ablations.test.ts
  - packages/bench/test/ablation-unreachable.test.ts
  - biome.json
supersedes: none
---

**What.** First attempts that did not hold. The property over random logs timed out at 30 seconds on embedded Postgres, where each run migrates a schema, with nine other agents on the machine. The unreachability test, written under core's tests, was refused by the lint rule that core's tests reach no other package.

**Why.** Three logs a run where one serves, a commit per planted item, and the wrong package for a test about every package.

**Result.** The two arms of a case share one log, planted in one transaction, and the default limit stays; a longer limit was tried first and taken back. The unreachability test lives in the bench package.

**Consequence.** None beyond the card.
