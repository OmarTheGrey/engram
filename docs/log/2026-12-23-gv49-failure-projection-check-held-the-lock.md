---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/projection-verify.ts
  - packages/core/test/unit/log/projection-verify.test.ts
supersedes: none
---

**What.** The review found that the first build ran the projection check inside `db.transaction`. On Postgres that took the log's advisory lock for the whole rebuild, a new stall on the guard path caused by an operator command. On SQLite the CLI's read-only handle took no write lock at all, so "an append waits for it" was false there, though the result stayed consistent.

**Why.** The test used a writable SQLite handle and asserted the append was refused, which pinned the stall rather than the consistency it was meant to show.

**Result.** The rewritten test asserts the opposite on SQLite, Postgres and a read-only handle: the append lands, the check is OK. It failed on the writable handle and on Postgres before the fix, and passed on the read-only one, as the review predicted.

**Consequence.** Closed by the snapshot decision entry.
