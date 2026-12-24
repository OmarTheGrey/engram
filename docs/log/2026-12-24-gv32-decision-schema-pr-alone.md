---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV32
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV32.md
  - docs/tasks/GV32b.md
  - docs/tasks/GV33.md
  - docs/roadmap.md
supersedes: none
---

**What.** This branch is card GV32's pull request 1 only. Its pull request 2, the behaviour (steps 2 to 4: `recordPolicy`, `recordMembership`, the option, the history on every surface), is written as card GV32b and not built. Card GV33 now depends on GV32 and GV32b, since its membership events are GV32b's. The card's Decision field (the auditor scope, the actor a policy change names) moves to GV32b with the code it decides.

**Why.** AGENTS.md rule 5: a schema pull request carries nothing else. Card GV9 (#352) landed its schema the same way. A card id per pull request keeps rule 10.

**Result.** Nothing here reads or writes the new field or table outside its tests.

**Consequence.** GV32b merges after this; GV33 after GV32b.
