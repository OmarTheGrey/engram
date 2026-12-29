---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV72
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/migrate-bodies.ts
  - packages/core/test/db/hostile-upgrade.test.ts
supersedes: none
---

**What.** The four older migrations that read stored bodies in SQL run over any log.

**Why.** A body the database's JSON reader refuses now steps aside while the migration's SQL runs, a plain one in its place, and is put back.

**Result.** Logs laid down as migrations 1, 3, 13 and 16 left them, with thirteen odd texts among plain rows, are upgraded on both backends: each body byte for byte as it was, or with migration 4's fields alone, and each plain row what it becomes in a log without them. The projection equals a replay's.

**Consequence.** No migration number and no change to any migration's SQL. A log with no such body pays one more look over its bodies in those four.
