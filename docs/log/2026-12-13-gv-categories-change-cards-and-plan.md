---
date: 2026-12-13
author: claude-orchestrator
type: change
card: GOVERN-PLAN
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/govern-plan.md
  - docs/tasks/GV9.md
  - docs/tasks/GV10.md
  - docs/tasks/GV11.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** The plan, nineteen cards, ADR 0073, the decision index and the consistency matrix were changed for the category axis.

**Why.** To carry ADR 0073's decision 30.

**Result.** Card GV9's schema change carries an optional category beside the level, existing items keeping their bodies and taking the default at read; card GV10 sets clearance per group, purpose and category and adds the category partition; card GV11's packs set one and an override may change it; GV12, GV13, GV5, GV8, GV31, GV34, GV24, GV37, GV17, GV39, GV46, GV26, GV30 and GV4 follow; card GV14 gains arm F, level alone, and GV28 follows it. The plan's sections 5, 6, 9, 11 and 16 changed; the matrix gained rows R23, O12 and P12.

**Consequence.** No code changed; card GV45's benchmark, on its own branch, is labelled by both.
