---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/backends.ts
  - packages/core/test/unit/plane/consent-review.test.ts
  - packages/core/test/bench/count.test.ts
  - packages/core/test/unit/residue.test.ts
supersedes: none
---

**What.** The first run of the core project with migration 15 (now 16) failed 23 tests in 10 files. The test emptier deleted from FTS5's settings table, which FTS5 refuses; the register test read only `CREATE TABLE`, so the index's tables seemed created by no migration; three tests pinned the migrations a version 13 log applies as `[14]`; the residue test summed the projection tier without the index; the statement counts were pinned before the index. The guard harness's Postgres case timed out at 300 seconds in both full runs, under other agents' load.

**Why.** Each held an assumption a new projection breaks.

**Result.** The emptier uses FTS5's delete-all; the register test adds a virtual table's shadow tables; the pins take every migration from 14 on; the counts are restated. The harness passes alone (33 tests, 99 seconds).

**Consequence.** A later migration needs no edit to those three pins.
