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

**What.** A read reads every withhold row of a person whose scope it reads as a member; of a person reached only through grants, its facet rows, pause and item rows naming items granted to it; and a narrowed read's person's pause. One statement of index seeks; other lookups seek each owner's rows.

**Why.** A withhold covers only an item its person owns in their own scope, so no other row decides; an item row of an unreached item would grow with hidden items. Facet rows and a pause are bounded by WITHHOLD_LIMIT.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** guard-plans.test.ts now guards the withholds table. A grant-reached person's facet rows and pause, read whatever they cover, are a stated timing disclosure beside card GV31's declared answer fields.
