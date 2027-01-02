---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/bench/guard-round-trips.test.ts
  - docs/decisions/0024-db-backends-synchronous-contract.md
supersedes: none
---

**What.** On Postgres a guard of ten items sends 23 statements where it sent 32, in the same three exchanges. Its explanation rows go in one statement, a savepoint nobody can need is not sent, and the read of what it returns is kept with its plan. The worker changes a row's values in place.

**Why.** The median was 10.2 ms against 10. The server parses, plans and answers each statement on its own.

**Result.** The commit, its sync, the record, its chain and every check are as they were. A name lost in that one read is undone by its savepoint and the read asked again.

**Consequence.** What is left of a guard there is the fetch, which card GV61 changes now, three exchanges and the sync.
