---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GOVERN-PLAN
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV10.md
  - packages/core/src/schema.ts
  - packages/core/src/policy/withhold.ts
supersedes: none
---

**What.** The fourth review of card GV45's benchmark found the plan's sensitivity model too coarse: one level per item and a clearance per group and purpose.

**Why.** Under that model a group that reaches `sensitive` for a purpose is cleared for every sensitive kind of content it can reach.

**Result.** In the benchmark this told engineers restructuring dates for operations, the people team's partners medical conditions for payroll, and a director emergency passphrases for planning. Cards GV9 to GV11 specified the same model for the product: four levels (`SensitivityLevel` in `packages/core/src/schema.ts`), and a purpose's reach that is one level for every kind of content, with no way to say that payroll reaches pay and not health. Card TW11's withholds use the same four words for how firmly an item is held back (`withhold.ts`), not as a reader's bar, so are unaffected.

**Consequence.** Sensitivity becomes a level and a category.
