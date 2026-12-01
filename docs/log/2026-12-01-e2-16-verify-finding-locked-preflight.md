---
date: 2026-12-01
author: claude-agent
type: finding
card: E2.16
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** Verification note O2. In 3 of 13 rounds, 8 to 10 processes opened one fresh SQLite log at once through `openWorkspace().open()`. One or two failed with "database is locked" in `inspectLog`, the opener's read-only preflight. That happened before any key work; the other processes converged on one digest key and one row.

**Why.** `inspectSqliteFile` opens the file with `DatabaseSync` read-only and sets no busy timeout. A writer's lock during another process's first migration makes the preflight fail at once instead of waiting. This branch did not change that code.

**Result.** No second key was ever made. On embedded Postgres, 8 processes on 3 fresh databases gave no error.

**Consequence.** A backlog row asks a later card to give the preflight handle a busy timeout.
