---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: GV73
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/evidence.ts
  - packages/core/src/plane/promote.ts
  - packages/core/src/plane/write.ts
  - packages/core/test/property/hidden-requests.test.ts
supersedes: none
---

**What.** A promotion, and the approval list, did more work when a lineage named a held item than when it named an unknown one: 5 to 11 bodies opened against 4 to 8.

**Why.** Three places looked each named item up: who wrote an ancestor, whether an ancestor shares the store's place, and what of the lineage the answer shows.

**Result.** Who wrote it is one statement that returns the acting person's own writes alone; the place is looked at only when another item holds it; the answer's ids come from one statement that returns what the promoter reaches.

**Consequence.** A list asks once for each request instead of once for each ancestor.
