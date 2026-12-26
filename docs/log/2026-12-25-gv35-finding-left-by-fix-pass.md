---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/supersede.ts
  - packages/server/src/routes.ts
  - packages/adapters/src/files/index.ts
  - packages/core/src/plane/simulate.ts
supersedes: none
---

**What.** Three things met, none from this card. (1) `writeClosures` reads the whole log around each accepted close, where a seek serves. (2) `POST /events` reads the whole log for each page, to find an item's earlier scope. (3) A `memory_read` asked in many words replays differently from how it ran on a store with its own search: the files store asks for every word, the simulator's scratch store has no search, so the plane takes any word.

**Why.** Found while counting rows and writing replay tests.

**Result.** Recorded, not fixed: (1) and (2) are core's supersession and the server's timeline, rare or paged calls; (3) needs the recorded search in the workload, a design of its own. A guard on the text index has no such difference.

**Consequence.** The next follow-up card takes the three.
