---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/snapshot.ts
  - packages/core/src/events.ts
  - packages/core/test/unit/log/snapshot.test.ts
supersedes: none
---

**What.** `restoreProjection` deleted the `reach_epoch` row when a snapshot held no epoch, dropping its generation column, so the generation restarted at 0 and could repeat a value a stale handle's principal snapshot key held.

**Why.** The epoch's seq and its generation share a row, and the restore treated the row as the seq alone.

**Result.** With no epoch the row is kept and `rebuild()` recomputes the seq after the tail (`fillReachEpoch`, which keeps the generation). A unit test restoring a payload with no epoch over generation 5 failed before (0) and passes now. Such a snapshot is now also unlikely: the cut's check finds a missing epoch row a difference.

**Consequence.** None beyond the fix.
