---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV61
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0073-the-govern-plan-revised-after-review.md
  - docs/tasks/GV61.md
  - docs/tasks/GV11.md
supersedes: none
---

**What.** Card GV11 stops choosing one category for an item. The item records every label demand its words must satisfy, and a reader must be cleared for each. The field goes first, as card GV61.

**Why.** Four reviews found card GV11 leaking in new places. The cause is older than any of them: a copy of a pay note and a health note was filed under health, and when the policy later cleared nurses for health alone, a nurse read the pay words. Run on 672ca4a01.

**Result.** GV61 written, GV11 rewritten with the reviewer's twelve planted faults and a new oracle as its tests, and an amendment to ADR 0073 drafted. It decides who takes a demand away, and what happens to an item no one left can read. Not accepted yet.

**Consequence.** Branch gv11-round6 is superseded and stays unmerged. Building waits for card GV59's baseline.
