---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/backends.test.ts
  - packages/core/test/db/backends.ts
supersedes: none
---

**What.** In a whole core run, 8,276 tests passed and one failed: this card's own, which says that a migrated Postgres schema is emptied and used again.

**Why.** It took the first schema the worker had kept, and that one was at its last use. A schema is dropped after fifty uses, so the next was a new one: right of the pool, and not what the test expected. It had passed in three whole runs by the luck of the order.

**Result.** With the schema aged by 49 uses first, the old test fails with the same words. The test now runs with none of the worker's schemas kept (`withNoneKept`), and passes after the same ageing. A second test states the rule it had met: one is dropped after its fiftieth use.

**Consequence.** A test of what a worker keeps begins with nothing kept.
