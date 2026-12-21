---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/test/unit/plane/second-look.test.ts
supersedes: none
---

**What.** The second look restores the base's semantics exactly. An item an event named after the snapshot is judged against the content the log says it held at the snapshot: the last allowed write, update or promotion of it at or before the snapshot's last event, absent after an erasure (`contentAt`). The last seq is read before and after the reach, which is reread, at last under the lock, when they differ.

**Why.** The review's finding 1: an item outside the snapshot's reach, granted during the store's search, became a candidate the base never made. Decided by the orchestrating session under the lead's delegation of 2026-12-03: registered decisions must not move.

**Result.** `second-look.test.ts` fails on the branch before this pass, passes on the base and after. Residual: an erasure between snapshot and lock that redacted the event, then the same id with the same content, is judged changed.

**Consequence.** None.
