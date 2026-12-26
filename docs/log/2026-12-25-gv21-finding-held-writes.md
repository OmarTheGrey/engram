---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV21
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/transaction.ts
supersedes: none
---

**What.** On Postgres a write held inside a transaction reports its own failure (a constraint, a type) at the next statement that needs an answer, not at its `run`, and a nested transaction's release is held too. So a body that catches a server error from a write inside a nested `db.transaction` and goes on would now see the whole outer transaction fail instead.

**Why.** Holding writes is what saves the round trips; their answers arrive with the next batch.

**Result.** No code in `packages/` catches a server error from a write inside a transaction (searched for SQLSTATE 23505 and unique-violation handling: none). A body that throws still rolls back to its savepoint at once. Reading `changes` sends what is held first. At most 256 statements are held. The Db contract suite passes.

**Consequence.** A future caller that must catch a write's failure reads its `changes` inside the nested call.
