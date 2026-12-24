---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/batch.ts
  - packages/core/test/unit/plane/batched-commit.test.ts
supersedes: none
---

**What.** In a batch every guard's record() ran in one transaction, so one guard's record throwing (its own read event refused) failed every guard of the batch with that guard's error. The module comment said so; the review flagged it.

**Why.** The batch treated any throw inside its transaction alike, a commit failure and one member's failure.

**Result.** A failing test first, on SQLite and embedded Postgres: lena's read event insert refused inside the transaction; the four guards were all rejected. After the fix (see the decision of the same date) lena's guard alone is rejected with its own error, the other three answer the single path's results run serially, and the log holds their three events.

**Consequence.** One guard's failure is that guard's.
