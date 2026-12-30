---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV72
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/src/twin/grant-facet.ts
  - packages/core/src/plane/item-events.ts
  - packages/core/src/plane/request-events.ts
  - packages/server/test/hostile-text.test.ts
supersedes: none
---

**What.** On Postgres, one memory holding half of a surrogate pair stopped every keyed fact its owner wrote and every grant of a facet.

**Why.** Card GV59d2 took a path of the stored body itself, which decodes every text in it. Two of its other statements took a caller's own id or list as given, so an id with U+0000 was a server error.

**Result.** Found by card GV72's test of every route, when the branch was put on top of that merge. The two statements read a field through `storedField`, which no text can fail, and the lists go through `listOf`. An id no record can have is answered as an unknown one. Every route answers alike on both backends again.

**Consequence.** The routes test is what a later slice has to pass.
