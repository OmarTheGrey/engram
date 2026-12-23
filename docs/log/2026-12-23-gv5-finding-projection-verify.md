---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/projection-verify.ts
  - packages/core/test/unit/log/projection-verify.test.ts
  - packages/cli/src/doctor.ts
supersedes: none
---

**What.** The review found `engram log verify --projection` compared neither `item_text_rows` nor the postings, though a guard on the index reads both: deleting an item's postings hid it from such guards and no check saw it. Doctor's warning advised a rebuild no surface runs.

**Why.** Card GV3's check lists its tables by hand; the index came after it.

**Result.** Failing tests first (a row marked sealed, a row deleted, an item's postings deleted, a posting forged), then the fix: the rows compared by scope and sealed flag, and per posting the items it lists against the rebuilt items', naming the item and never the word. All pass on both backends. Doctor's warning now names the verify command.

**Consequence.** Still open: no surface rebuilds the projection in place; a log that differs can only be named, not repaired. A candidate for a later card.
