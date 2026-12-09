---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW18
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/hold-table.ts
  - packages/core/src/db/migrate.ts
  - packages/core/src/side-tables.ts
supersedes: none
---

**What.** Review-first marks live in a side table of their own, `review_marks` (migration 13), not in card TW11's `withholds`; each set or clear is one gate event naming no scope; the table is registered for erasure and its sweep deletes rows naming the person as owner, setter or asker. Marks are set only under an approval route for the person's scope naming `owner`.

**Why.** A withhold keeps an item from a reader; a mark keeps an answer from leaving: different targets, readers and lifetimes. Without an owner route no one could release a held answer.

**Result.** TW19 takes migration 12; this card takes 13, the next free id at the final rebase. `twin.yaml` sets no approval block, so it cannot hold today; it is not edited.

**Consequence.** Card TW30 decides whether the twin profile routes person requests to their owner.
