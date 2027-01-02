---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/backends.ts
  - packages/core/test/db/backends.test.ts
supersedes: none
---

**What.** A test's Postgres log is a migrated schema emptied and used again, not one made and dropped.

**Why.** Making the tables took 521 ms and dropping them 351 on a busy machine; emptying them takes 2. Postgres tests were two thirds of core's time.

**Result.** `migrated()` and `migratedPair()` give what `migrate(open())` leaves, compared table by table, index by index and row by row, after a log that was used too. A schema of whose tables, columns, constraints, statistics or migrations the server's catalogue says anything else than at the start is dropped. Tests of the migrations, of plans and of what an erasure leaves in the database's bytes keep `open()`.

**Consequence.** A new test asks for `migrated()`.
