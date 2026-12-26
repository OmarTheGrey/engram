---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV53
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/core/src/db/durability.ts
  - packages/cli/test/guard-batch.test.ts
supersedes: none
---

**What.** While fixing the review's first finding: GET /viewer stated the `--durability` flag, `full` when none was given, not what the connection does. A Postgres database set to `synchronous_commit = off` was stated as full, and so was an in-memory log.

**Why.** `full` sets nothing on the connection, so the database's own default holds. durability.ts already said the mode is read back and never taken on trust from the flag; the served field did not follow it.

**Result.** The opener reads `durabilityReport` once when it opens the log, and the field states full, normal, memory or other. Three tests, red before: SQLite, in memory, and Postgres with the database's default changed.

**Consequence.** With the survival sentence added, the old field would have promised a power loss survived where it is not.
