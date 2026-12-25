---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - packages/core/test/unit/policy/clearance.test.ts
supersedes: none
---

**What.** The diff keys a clearance by group and purpose (`member team:legal/*`), its reach by category, a default by scope level and class, and a reach by purpose or purpose and category. The ceiling flags a raised clearance, a category added to one, a new entry, a group's entry dropped, a candidate with no clearance under a ceiling with one, a lowered or dropped default, a default moved to a category some clearance admits it in where it did not, and a reach raised in a category.

**Why.** Conservative, as the rest of the check: a new entry may narrow a group, but flagging it costs a review, while missing a widening costs a leak.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** `engram policy diff` names every clearance change.
