---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - packages/core/test/unit/log/snapshot.test.ts
supersedes: none
---

**What.** `openProjection` read the head row and the last seq in two statements outside any transaction. An append by another process between them looked like a projection behind, and the open rebuilt under the lock for nothing, moving `reach_epoch.gen` and dropping every handle's principal snapshots.

**Why.** The check was written as a cheap test before the lock, with nothing judging it again under it.

**Result.** The open now judges again inside the rebuild's transaction (`headAgrees`, then `rebuildLocked`). A unit test with a handle whose first read of the last seq sees one event more failed before (the generation moved) and passes now.

**Consequence.** A rebuild at open happens only for a projection still behind under the lock.
