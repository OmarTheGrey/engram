---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GOVERN-PLAN
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/db.ts
  - packages/core/src/db/postgres-worker.ts
  - packages/core/src/db/sqlite.ts
  - docs/tasks/GV6.md
supersedes: none
---

**What.** A read snapshot outside the write lock needs a second database connection on each backend.

**Why.** ADR 0073 decision 9 asked for a read-snapshot primitive so a decision is made outside the write lock.

**Result.** The Db contract offers only `transaction` (`packages/core/src/db/db.ts`). The Postgres worker holds one connection (`max: 1`, `postgres-worker.ts`), and every SQLite outer transaction begins `IMMEDIATE` on the handle's one connection (`sqlite.ts`). A snapshot that does not block the writer must open a second connection: a deferred read on the same WAL file, or a `REPEATABLE READ READ ONLY` transaction on a second Postgres connection.

**Consequence.** Card GV6 opens it only under its option and writes the amendment to ADR 0024.
