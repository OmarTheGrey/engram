---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/sqlite.ts
  - packages/cli/src/erase.ts
supersedes: none
---

**What.** Settled, for E9.14-7: `openSqlite` takes `readOnly`, and verify-receipt opens a SQLite log with it after reading its bytes; a Postgres session is set read only.

**Why.** The verifier's own close moved the WAL into the file.

**Result.** A read-only open on a WAL log may create empty `-wal` and `-shm` files when none exist; it never changes a byte of either when they do (tested).

**Consequence.** Nothing.
