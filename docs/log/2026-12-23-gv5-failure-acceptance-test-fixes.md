---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/text-index.test.ts
supersedes: none
---

**What.** The card's test, committed failing first, needed four changes after it, none to what it asserts of the plane. Its Postgres probes read a `tsvector` column, which the posting table replaced (failure entry of today), so its snapshot, byte scan and postings count read the posting table. Its shred case ran under the twin profile, which refused the team write it relies on; it runs under the test policy with shred, and the write's allow is now asserted. Its no-option case interleaved reads and guards on two logs, so a guard's read event on one log moved the next read's answer; the reads now run before the guards. The migration's fill drops the posting table on both backends.

**Why.** Each was a fault of the test's set-up against the code, not of the code.

**Result.** 22 tests pass on both backends.

**Consequence.** The test's assertions stand as first written.
