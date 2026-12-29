---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/db/kept-plans.test.ts
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/postgres-worker.ts
supersedes: none
---

**What.** Fourteen faults planted in the kept plans are all caught.

**Why.** What matters here is what happens on a session that is not the expected one, which no ordinary run meets.

**Result.** Among them: a lost name thrown at the caller, each of the three errors left out, any error taken for one of them, no rollback, a handle that goes on naming, a read inside the transaction named, a declared pooler sent names, a digest of part of the text, no bound, and a name in doubt used again. No fault was in the source.

**Consequence.** The pooler is simulated: transactions take turns on two connections the handle believes to be one. No PgBouncer was run.
