---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV3
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/events.ts
  - packages/core/src/plane/read.ts
supersedes: none
---

**What.** The read's second look under the lock rereads only the items the events after its snapshot's seq name, and keeps the rest of the snapshot; the seq is read before the reach, so a commit in between is reread. The items in all live in `projection_head`, not as a total row of `item_counts`. A read count stays when its item is erased. A by-id read counts its reach with one indexed `count(*)` and reads its one item under the lock.

**Why.** Every projection change is an event naming its item, appended under the same lock, so the erasure and adoption guarantee holds. The head is read anyway. Read events keep erased ids, and an id left in a store may be adopted again, whose utility counts those reads.

**Result.** A test commits seven kinds of change while a read awaits the store's search; both paths decide alike.

**Consequence.** Presets unchanged.
