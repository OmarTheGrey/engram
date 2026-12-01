---
date: 2026-12-01
author: claude-agent
type: decision
card: L10
chapter: design
pillar: plane
hypothesis: H3
evidence:
  - packages/core/src/lint/model.ts
  - fixtures/faults/model/contradiction-update.flag.json
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** The wording: a new third line, 'Two statements that give different values for the same attribute of the same subject are a contradiction, even when one reads as a later update of the other: both are still stored as true, so answer "contradiction".', placed before the "consistent" rule.

**Why.** Written from item 44's text and reason (two live items holding conflicting values), not tuned: no live call was made, and it was checked only on the new pair with a scripted model. An added line keeps the other rules word for word; placed before the "consistent" rule, "add detail" cannot be read as covering an update.

**Result.** With the scripted judge, the pair is flagged at seeds 1 to 3 in both fixture runs; a pipeline check, not a real model's reading.

**Consequence.** If wrong, a model may over-flag updates on LongMemEval; H3's pilot (card PC8) measures it.
