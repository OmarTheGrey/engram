---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV62
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/test/unit/plane/hidden-lineage-kind.test.ts
supersedes: none
---

**What.** A write that named an item its writer may not read, and submitted the same words, was answered with that item's kind, version and author. An unknown id is answered with nothing, so the answer told that the item exists and what it says. Found by the second review of this card.

**Why.** Card TW61 lowers a write to the kind of the version that first held its words, looking at the items its lineage names. It asked only whether the writer reads the item's scope. Clearance came later, with card GV10, and a withhold was never asked.

**Result.** An item is looked at only when its writer may read it now: its scope or a live grant, no withhold, and its clearance. The two answers are now the same.

**Consequence.** Only a policy with clearance, or a withhold, was exposed. No registered preset has either.
