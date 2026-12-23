---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/projection-verify.ts
  - packages/core/test/unit/log/projection-verify.test.ts
  - AGENTS.md
supersedes: none
---

**What.** `verifyProjection` reads one read-only snapshot that holds no write lock: REPEATABLE READ READ ONLY on Postgres, with the idle-in-transaction limit lifted for that transaction alone, and BEGIN DEFERRED on SQLite. Not `db.transaction`.

**Why.** On Postgres `db.transaction` takes the log's advisory lock, so an operator's check stalled every guard, read and write of a server on the log until their 30-second timeout. A snapshot gives the same consistency without the wait. The rebuild runs between two statements, which Postgres counts as idle, so a large log would otherwise be cut off mid-check.

**Result.** On both backends and through SQLite's read-only handle, an append made while the check reads lands at once, and the check is OK.

**Consequence.** AGENTS.md's `--projection` line reworded.
