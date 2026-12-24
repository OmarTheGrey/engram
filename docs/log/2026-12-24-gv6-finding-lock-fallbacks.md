---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/plane/principal.ts
supersedes: none
---

**What.** Two reads of the reach still fall back to the log's write lock when an optimistic read sees the log move: `IndexedReach`'s constructor (items.ts, after SNAPSHOT_TRIES) and `resolvePrincipal` (principal.ts, after TRIES), each through `db.transaction`. Under heavy writing, a guard can so take the lock before its own decision.

**Why.** They predate a read snapshot; `Db.snapshot` gives the same consistent view without the lock.

**Result.** Not changed here: a snapshot is refused inside a transaction, and both may run inside one (a write's own reach reads), so the swap needs each caller checked.

**Consequence.** A point for card GV51 (its item 3, the snapshot brought forward by its events).
