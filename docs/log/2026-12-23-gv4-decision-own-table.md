---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - packages/core/src/residue.ts
  - packages/core/src/side-tables.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** The epoch is its own one-row table, as the card says, not a column of `projection_head`. Its read and its upsert are listed in `GUARD_PATH`, and `reach_epoch` is a guarded table there: both are index seeks on SQLite and Postgres, before and after ANALYZE. The table is exempt from the person sweep and searched in the residue scan's projection tier.

**Why.** A column would have saved one statement per reach-changing append, but changed every reader and writer of the head row and card GV19's snapshot, for a primary-key upsert. Guarding a one-row table costs nothing and keeps the rule uniform.

**Result.** The lead's delegation of 2026-12-03. An allowed write runs 18 statements, not 17.

**Consequence.** The residue rows' projection tier grows by one row a run; the merge step regenerates them.
