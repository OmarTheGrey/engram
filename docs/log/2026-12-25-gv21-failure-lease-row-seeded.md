---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/backends.test.ts
  - packages/core/src/db/migrate.ts
  - packages/core/src/db/lease.ts
supersedes: none
---

**What.** Migration 22 first seeded `writer_lease` with its one row (epoch 0), and `logEmptier leaves a used log as a freshly migrated one` failed on both backends: an emptied log had no row where a fresh one had one.

**Why.** The emptier deletes every row but the migrations'; a seeded row makes a fresh log differ from an emptied one, as card GV3's head row would have.

**Result.** The migration creates the table empty; the first lease writes the row by an upsert; `leaseRow` answers epoch 0 with no holder for a table with no row. The emptier test fills the table too, so a later table it skips still fails there.

**Consequence.** A log no server has served has no lease row; `engram doctor` says epoch 0.
