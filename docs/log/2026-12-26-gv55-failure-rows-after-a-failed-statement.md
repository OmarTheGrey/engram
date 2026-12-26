---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV55
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres-worker.ts
  - packages/core/test/db/rows-after-failure.test.ts
  - packages/bench/src/residue/check.ts
  - packages/bench/src/rls/run.ts
supersedes: none
---

**What.** The card's review found a second wrong answer with no error. Outside a transaction, after a statement that failed with some rows already sent, the next `get` could give nothing for a row that was there, and `all` gave nulls first. In the code since card E1.1.

**Why.** postgres.js 3.4.9 sets its row counter back only when a command completes. A ROLLBACK is one, so transactions hid it. Counts, columns and RETURNING are read elsewhere and were right.

**Result.** The holes are left out, and the rows compared with the server's count; a difference closes the handle. No committed result could have met it: card GV46's run stops at any failed statement, and six of the residue check's eight Postgres runs, watched, answered no statement with a failure; the other two differ only in the store, Letta's.

**Consequence.** A driver's result is checked, not trusted.
