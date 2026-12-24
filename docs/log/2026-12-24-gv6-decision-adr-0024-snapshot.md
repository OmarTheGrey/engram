---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0024-db-backends-synchronous-contract.md
  - packages/core/src/db/sqlite.ts
  - packages/core/src/db/postgres.ts
  - packages/core/test/db/contract.ts
supersedes: none
---

**What.** ADR 0024's amendment: `Db.snapshot(fn)` is a member of the contract, optional on the interface. SQLite: a deferred read transaction started by a first read, on a second `query_only` connection (an in-memory log on its own connection, `query_only` for the call). Postgres: `REPEATABLE READ READ ONLY` on a second worker connection, the handle's search path set per transaction, `SELECT 1` fixing the view. A Statement picks its connection when it runs; a transaction inside a snapshot, and a snapshot inside a transaction, are refused.

**Why.** The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project". Choosing at run time lets the read decision run in a snapshot unchanged; optional keeps every wrapper compiling, one without it deciding under the lock.

**Result.** The contract suite and snapshot.test.ts pass on SQLite and embedded Postgres.

**Consequence.** Wrappers forward it with `forwardSnapshot`.
