---
date: 2026-12-03
author: claude-agent
type: decision
card: CDEL
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/adapters/src/mem0/index.ts
supersedes: none
---

**What.** Mem0 offers `deleteIf` as best effort (get, compare, delete, serialised with the instance's own writes) and claims no atomicity.

**Why.** Mem0 (mem0ai 3.3.1) has no conditional delete or version check. Without the method the purge would re-read and then delete, a wider window; with it the window is Mem0's own two calls, and only another client of the same store (another instance over one database file, Mem0's own API) can fall into it.

**Result.** Mem0 passes the seven conformance cases (its serial queue orders the race case); the receipt names its window, and the residue configs say so.

**Consequence.** A Mem0 release with a conditional delete would let the adapter claim it; a backlog row records the window.
