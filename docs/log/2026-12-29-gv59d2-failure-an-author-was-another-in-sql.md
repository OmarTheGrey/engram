---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/evidence.ts
  - packages/core/src/plane/hits.ts
  - packages/core/test/unit/plane/approvals-one-in-sql.test.ts
supersedes: none
---

**What.** An author of an item, whose id held half a surrogate pair, could have approved it.

**Why.** A database keeps such a half as the mark U+FFFD. Who wrote an item was read from the events' column, so the author's own id was not in the list of those who may not approve. By the same mark an item above a reader's clearance, or granted to another, was taken for the reader's own. Before the card every one of these was read from the record. Card GV59d1 met the same fault in its guard.

**Result.** The database still finds the candidates. Whose an item is, who wrote it and whom a grant names are decided on the record. Two such principals, each in either part, now get the answers and leave the events they did before the card.

**Consequence.** No released version had this.
