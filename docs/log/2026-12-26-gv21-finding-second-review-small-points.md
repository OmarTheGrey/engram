---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/lease.ts
  - packages/core/src/db/postgres-driver.ts
  - packages/core/test/db/prefetch.test.ts
  - packages/cli/src/doctor.ts
  - docs/postgres.md
supersedes: none
---

**What.** Four smaller points. A write read with `get` or `all` (RETURNING) left answers sent ahead over its table in use, against `Db.prefetch`'s contract; no guard does both today. The same form, outside a transaction, passed the lease's fence. A checkout without the patched driver pays about twelve times the exchanges and nothing said so. `GET /health` answers ok while the log is away or the lease lost.

**Why.** Each rule was written for `run`, the usual form of a write; the driver and health are outside every count.

**Result.** The first two are mended, each with a test. `engram doctor` warns of an unpatched driver. The run book says health asks the log nothing and names what to watch.

**Consequence.** A health route that reports the log is not built: it needs a schema change a card should carry.
