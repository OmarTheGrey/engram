---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW61
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/test/unit/plane/content-floor.test.ts
supersedes: none
---

**What.** The floor follows lineage transitively through the projection's lineage of each named item, but reads a named item only when the writer may read its scope (`readableScope`); a lineage entry naming no item is passed over.

**Why.** The kind recorded tells the writer whether the named item held these words: reading an item the writer may not read would let anyone probe its content by naming it in lineage and watching the kind.

**Result.** An agent's words copied under a new id whose lineage names its item are `model`, shown guessed in the profile and inferred in the export. A copy under a new id with no lineage, or naming only items the writer cannot read, is recorded at the writer's source.

**Consequence.** The oracle judges the item's own versions only; the lineage floor only lowers further, so it is a necessary condition.
