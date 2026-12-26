---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV34
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/clearance.ts
  - packages/core/src/plane/guard.ts
supersedes: none
---

**What.** A fourth limit. An asker who guards once alone and once with an audience of one learns, of the items the asker may read, which that person may read too. So the audience answers, item by item, a question `who-can-read` answers with grant holders named to the item's owner only (card E2.13): a reader who is not the owner can learn that a named person holds a grant, or is not cleared for a category.

**Why.** Any correct narrowing shows it: the answer must depend on what the member may read. An item the asker may not read stays out of the answer either way.

**Result.** Stated, not closed. Each probe is a read event whose reason holds the audience's digest, so a burst of single-member audiences is visible in the log.

**Consequence.** Card GV26's case lists it; card GV31's option covers items, not this.
