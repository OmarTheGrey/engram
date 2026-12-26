---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV21
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/lease.ts
  - packages/core/src/db/db.ts
  - packages/server/src/workspace.ts
  - docs/decisions/0024-db-backends-synchronous-contract.md
  - docs/postgres.md
supersedes: none
---

**What.** A holder whose lease session ended asks for the lock again, under its own epoch: after its log's handle has a new session (`Db.session`), and every ten seconds. Three outcomes: held; lost, for good, when the row has moved on; interrupted, when another session has the lock and the row has not moved.

**Why.** The review proposed two outcomes. A silent cut leaves the holder's own old session holding the lock until keepalives end it, and calling that lost would stop a healthy server. Not taken: a new epoch for a deposed server, whose store may be behind, or ending its process.

**Result.** One exchange a check on the lease's own connection; none added to a guard or a write.

**Consequence.** For at most ten seconds after a cut a second server may be let in; the fence then refuses the first (docs/postgres.md).
