---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: PC12
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/tasks/PC12.md
  - docs/tasks/govern-plan.md
  - docs/decisions/0073-the-govern-plan-revised-after-review.md
  - docs/research/evaluation-plan.md
supersedes: none
---

**What.** Where the card's draft and the merged documents differed, the merged documents won.

**Why.** The draft predates cards PC11 and PC13.

**Result.** The five lines of work are the plan's section 15, not the draft's wayfinder split (GV22, GV25 and GV46 in line 1, GV32 and GV33 in line 3, GV47 in line 4, GV35 and GV36 in line 5); local handover files are replaced by the plan's sections 14 and 15, ADR 0073 and the evaluation plan; H4 is an estimate with intervals; the arms card is PC13; the evaluation plan's last section was already closed, so only its section 8 is aligned; intervals are the cluster bootstrap; gate C's requests are 2,512 to 5,216, not at most 5,010, since the second judge re-asks 1 to 3 judge calls a session and MEM-INV-Bench writes 8 agent notes.

**Consequence.** The card cites only paths in the repository.
