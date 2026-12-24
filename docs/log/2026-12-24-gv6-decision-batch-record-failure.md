---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/batch.ts
  - docs/architecture.md
supersedes: none
---

**What.** A guard's record that throws inside the batch's transaction is wrapped as RecordFailed; the transaction rolls back whole and the batch is decided again by the single path under the lock, as a stale batch is, so each guard's failure is its own. Any other throw of the transaction (the commit itself, the handle) still answers every guard with the error.

**Why.** The review suggested a per-member fallback on a non-database error. Classifying errors is fragile, and the throw's place already says enough: a record throwing comes before the commit, so nothing landed and redeciding appends nothing twice. A commit that throws may have landed on Postgres, so a redecide there could append a guard's read event twice; failing all keeps one event per guard.

**Result.** batch.ts and architecture.md say so.

**Consequence.** Card GV7's bounded lock wait applies to the redecide path as to any single guard.
