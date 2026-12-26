---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV21
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/db.ts
  - packages/core/src/db/lease.ts
  - packages/core/src/plane/store-change.ts
  - docs/postgres.md
supersedes: none
---

**What.** The fence before a store change is one read of the lease's row (`Db.fence()`), not a fenced transaction as the review proposed. A handle with no lease has no fence.

**Why.** Both leave the same window, between the check and the store's own change, which no lock of the log can close. A transaction would take the log's lock, cost two exchanges, and, lost at its empty commit, report a doubt about nothing. An optional method keeps research handles, which take no lease, at the statements they had.

**Result.** One exchange more for each served store change on Postgres; none on a guard, which changes no store.

**Consequence.** A store that could itself refuse a stale epoch would close the window; no adapter offers one.
