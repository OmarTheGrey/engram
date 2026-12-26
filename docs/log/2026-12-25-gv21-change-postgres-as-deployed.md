---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/postgres-worker.ts
  - packages/core/src/db/lease.ts
  - packages/core/src/plane/prefetch.ts
  - packages/core/test/bench/guard-round-trips.test.ts
  - packages/core/test/db/single-writer.test.ts
  - packages/core/test/db/reconnect.test.ts
  - packages/server/test/round-trips.test.ts
  - packages/cli/test/lease.test.ts
  - docs/postgres.md
supersedes: none
---

**What.** Postgres as deployed, on the embedded server: batched and pipelined statements with `Db.prefetch`, so a warm guard on the text index takes three round trips (served too); `prepare: false` and a simulated transaction-mode pooler; reconnection after a lost connection (a guard answers an empty context, any other served call 503 `log_unavailable`); a replica refused; the writer lease with its fencing epoch (migration 22), taken by `engram serve` and `engram mcp --http`; `engram doctor` and `engram_doctor` report it; `docs/postgres.md`.

**Why.** Card GV21; ADR 0073 decisions 12 and 21; feedback F10.

**Result.** The three acceptance files pass on SQLite and embedded Postgres. Pilot-run code edited: `postgres.ts`, `postgres-worker.ts`, `plane/read.ts`, `plane/guard.ts`, `plane/principal.ts`, `events.ts`, `items.ts`, `log/chain.ts`, `plane/text-index.ts`, migration 22. Registered bytes: see gv21-finding-registered-bytes.

**Consequence.** Cards GV43 and GV44 can build on the lease; GV48 measures a managed database.
