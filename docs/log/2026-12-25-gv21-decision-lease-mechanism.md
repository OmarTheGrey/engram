---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV21
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/lease.ts
  - packages/core/src/db/migrate.ts
  - packages/core/test/db/single-writer.test.ts
  - docs/decisions/0024-db-backends-synchronous-contract.md
supersedes: none
---

**What.** The writer lease's mechanism per backend, and a replica refused. Postgres: a session-level advisory lock (`pg_try_advisory_lock`, keyed by the schema) on a direct connection of its own, and the fence as a plpgsql function `engram_fence` raising SQLSTATE EL001, sent with the begin. SQLite: an exclusive lock on `<log>.lease` (a SQLite file in exclusive locking mode, released by the operating system at exit), the fence one read of `writer_lease`. A replica, or a read-only session, is refused at open and at each reconnection.

**Why.** The card asks for exclusion that ends with the session and never by a timer, and a fence a paused writer cannot pass. A row with a timestamp alone would need a timer; a replica cannot serve reads at the head (ADR 0072 decision 14).

**Result.** On both backends: a second server refused, a killed holder's lease passed on, stale epochs refused.

**Consequence.** ADR 0024 amended.
