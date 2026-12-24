---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV8
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/withhold-table.ts
  - packages/core/src/plane/withheld.ts
  - packages/core/src/items.ts
supersedes: none
---

**What.** A read reads every withhold row of a person whose scope it reads as a member; of a person reached only through grants, the facet rows, the pause and the item rows naming items granted to it; and a narrowed read's person's pause. One statement of index seeks. Other lookups seek each item owner's rows once.

**Why.** A withhold covers only an item its person owns in their own scope, so no other row decides anything; an item row of an unreached item would grow with hidden items. Facet rows and a pause are a person's state, bounded by WITHHOLD_LIMIT.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** guard-plans.test.ts now guards the withholds table.
