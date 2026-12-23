---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV49
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/unit/plane/withheld-cost.test.ts
  - packages/core/src/items.ts
  - packages/core/src/plane/adopt.ts
supersedes: none
---

**What.** Widening the plan test to the paths card GV3's re-review named found three costs: the store's adoption read the whole projection twice for one scope's items; a scope's retention read planned a scan of `read_counts` on Postgres before ANALYZE; a withhold in force made a read load every body it reached, though only a facet row reads content.

**Why.** The first plan test never ran the sweep, adoption, eviction or withheld paths.

**Result.** Fixed: a scope index seek, a lateral seek per item on Postgres, and `Withheld.needsContent`, so an item withhold costs no body. Fourteen more statements are listed, each a seek on both backends.

**Consequence.** The `withholds` side table is still read whole once per read on a log that ever held one (at most 256 rows a person); it is not a guarded table.
