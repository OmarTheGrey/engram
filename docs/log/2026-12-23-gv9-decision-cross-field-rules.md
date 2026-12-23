---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV9
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/server/src/contract.ts
  - packages/server/src/disclosure.ts
  - packages/core/src/policy/diff.ts
supersedes: none
---

**What.** Four smaller choices. The cross-field rules zod states as refinements (a label needs version 2; an event at least its item's version; a default sets a level or a category; a clearance names a group or a reader level) are also written into the generated JSON Schema. `MemoryEventFields`, the event without its rule, serves contracts that omit fields. GV31's disclosure list admits a labelled own item and version 2 events. The block's clearance keys a group by scope (`member`) or a reader level (`reader`), with an optional purpose.

**Why.** One rule on every validator; zod refuses `omit` on a refined object; GV31's selector would otherwise refuse an asker's own labelled write.

**Result.** Schema fixtures pass both validators; every project's tests pass.

**Consequence.** Cards GV10 and GV11 may refine the block's rows; each lifts its own refusal.