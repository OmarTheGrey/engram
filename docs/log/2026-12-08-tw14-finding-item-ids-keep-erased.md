---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW14
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/core/src/plane/twin.ts
  - packages/core/test/unit/plane/disclosures.test.ts
supersedes: none
---

**What.** After an offboarding a read event still names erased item ids in `item_ids`, and card TW13's `twinAsksOf` returns those ids as they are; only the explanation rows are deleted with the item.

**Why.** The owner's record must show nothing of an erased item, not even its id beside the reader (the card's risk).

**Result.** The projection never reads `item_ids` for items: it joins each read to its stored explanation rows and to the projection, so an erased item has neither and leaves no row. It reads an ask through `readAskedOf` rather than `twinAsksOf`, and takes from `item_ids` only whether an ask returned anything (evidence or refused). The unit test checks the log still names the id and the record does not.

**Consequence.** A later consumer of `twinAsksOf` that shows ids to anyone must filter them the same way.
