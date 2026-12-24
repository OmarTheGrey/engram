---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV51
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - docs/architecture.md
supersedes: none
---

**What.** A carry has the lock's second look's blind spot for longer. Rows written outside appendEvent on another handle are caught only when the epoch's event is not one that moves it; a projection edited by hand and repaired by `rebuild()` elsewhere is met at the snapshot's next read whole, which the carry budget brings, where GV4 met it at the next reach-changing event. Under the lock a candidate is read whole and judged by the read filter on its current row, so a stale column changes which ids are considered and the counts: nothing the reader may not read is returned, though an item the edit hid may be missed.

**Why.** Found while bounding the carry.

**Result.** Stated in `principal.ts` and `docs/architecture.md`; `engram log verify --projection` still names such an edit.

**Consequence.** GV50's proposed rebuild counter in `projection_head` (a migration) would close both.
