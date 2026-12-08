---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/visible.ts
  - packages/core/src/plane/disclosures.ts
supersedes: none
---

**What.** Review finding F1: a read stores each explanation's `grants_used` as its reader was shown them (`read.ts` through `disclosedGrantsUsed`), so `grants[<i>]:<to>` counts `<i>` among the grants naming the reader, not on the item. The record read that index straight off the item's grants: with grants [Alex, Sam] and Sam reading, it named Alex's grant, and said "removed" once Alex's was removed though Sam's held.

**Why.** Every earlier test of the card, at every layer, used items with a single grant, where the two numberings agree.

**Result.** `grantOf` takes the index among the reader's grants and keeps it only when the label's `to` agrees, else the reader's grant with that `to`. Card TW13's evidence is not affected: it reads the index on the item already disclosed to the asker.

**Consequence.** A consumer of a stored explanation's `grants_used` must read it in its reader's numbering.
