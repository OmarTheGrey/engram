---
date: 2026-12-01
author: claude-agent
type: failure
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/model/trace-replay.test.ts
  - packages/core/test/model/replay.ts
supersedes: none
---

**What.** Two trace replay tests failed after the purge: they pinned E18-F7's divergence at steps 23 and 29.

**Why.** I had not looked for tests of the old rule outside the erasure tests before changing it.

**Result.** E18-F7 moved to FIXED, its marks removed, both scenarios now replay to their end (226 tests pass); the trace replay row is rerun.

**Consequence.** The row moves with this card (its decision entry).
