---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-hits-work.test.ts
  - packages/core/test/property/hidden-work.test.ts
supersedes: none
---

**What.** The card's own test of a guard's work held the lineage leak in place.

**Why.** It counted the statements of a guard whose items name ancestors, found one more than without, and wrote that number down as the budget. It asked whether the count was small, never who could see it move.

**Result.** A budget pinned to what the code did passed over the fault the review then found. The test now expects one count whatever a lineage names.

**Consequence.** A count that differs between two cases has to be asked what tells them apart before it becomes a budget. The new parity property asks it of every case it draws.
