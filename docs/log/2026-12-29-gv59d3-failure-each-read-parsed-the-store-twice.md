---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - packages/core/src/plane/store-hits.ts
supersedes: none
---

**What.** A read with text over a folder of 10,000 memories opened, read and parsed all of them twice: once to adopt what was new, and once more for the store's own search.

**Why.** Adoption lists a store, and a list was the only thing a store could be asked. The search then asked again, since nothing carried what the adoption had found. The owner's retention sweep also read every item of the scope to find that none was due.

**Result.** About 430 of the 10,000 files lay in the scope adopted. The rest were parsed and dropped, twice, on every read, and once a minute by a server in the background.

**Consequence.** Card GV59d3 asks a store what changed, gives one look to both, and lets a sweep with nothing due end on the projection's counts and columns.
