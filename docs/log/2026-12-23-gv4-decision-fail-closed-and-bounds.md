---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV4
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/events.ts
supersedes: none
---

**What.** A served snapshot stands for the reach at the head read with its epoch, so the lock's second look covers later events as before. Under the lock the key is read again: an epoch behind the snapshot's or between it and that head, or a head behind it, throws inside the transaction, nothing is appended, and the read runs again without the snapshot. In review: stale snapshots are dropped too (its own entry). The map holds 256 snapshots and 100,000 rows, least recently used out, each frozen.

**Why.** Rule 4, fail closed: rebuilt, never served. The bench's governance faults edit the projection by hand, then rebuild; without the drop the second read was served the corrupt reach.

**Result.** Under the lead's delegation of 2026-12-03.

**Consequence.** An epoch edited back by someone with database access goes unseen by the plane; `engram log verify --projection` finds it.
