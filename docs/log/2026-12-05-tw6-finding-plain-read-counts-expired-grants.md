---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW6
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/read-within.test.ts
  - docs/decisions/0047-by-id-read-and-scope-list.md
supersedes: none
---

**What.** A plain read (no narrowing) still counts an item a reader reaches only through a grant the read filter does not admit, as ADR 0047 decided; only a narrowed read drops it.

**Why.** Card TW6's review found that a former grantee could tell an expired-grant fact exists from the profile's `filtered 1`; the fix narrows the profile read rather than change every read.

**Result.** `/read` and `engram read` with text or none answer `filtered` and "N by a grant's class or expiry" as before, so a former grantee can still learn that a grant to it once existed on an item it can no longer read. The narrowed read gives no such count (`read-within.test.ts`).

**Consequence.** Card TW13's ask must read through `ReadQuery.within`, never a plain read, and the ADR 0047 amendment says so; changing the plain read is a decision for the lead (a registered condition reaches it).
