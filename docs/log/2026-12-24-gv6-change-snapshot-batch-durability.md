---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/db.ts
  - packages/core/src/db/sqlite.ts
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/postgres-worker.ts
  - packages/core/src/db/durability.ts
  - packages/core/src/plane/batch.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/batched-commit.test.ts
  - packages/core/test/db/snapshot.test.ts
supersedes: none
---

**What.** Card GV6. `Db.snapshot` on both backends (a second connection, opened on first use); `plane/batch.ts`, guards collected under `commit: { batch }`, decided on one snapshot by read.ts's `decideRead`, committed in one transaction when no non-read event and no moved access time came since, else decided again under the lock; the durability mode (`db/durability.ts`), `--durability` and `--guard-batch` on serve, mcp, guard and mcp install, `engram doctor`'s durability check; the stateful batch step; ADR 0024's amendment.

**Why.** ADR 0073 decision 9; the plan's rule 5.

**Result.** Both options absent from every preset and registered config; registered decisions unchanged (the registered-bytes entry). Pilot-run code edited: db.ts, sqlite.ts, postgres.ts, postgres-worker.ts, transaction.ts, plane/read.ts (split into prepare, decide and record, statement for statement). Registered bytes: nineteen replays and the GateMem bench, zero new calls; eleven MANIFEST rows byte for byte.

**Consequence.** GV7 and GV51 build on the snapshot and the collector.
