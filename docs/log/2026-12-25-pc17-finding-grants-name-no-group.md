---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: PC17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/bench/src/ablation/team-memory.ts
  - packages/core/src/policy/evaluate.ts
  - packages/bench/test/ablation-team-memory.test.ts
supersedes: none
---

**What.** The benchmark grants facts to teams, roles and the organisation. The plane's grant names one principal or an id pattern, matched against the reader's id alone, never a membership.

**Why.** Card PC17 is the first to load the benchmark into the plane.

**Result.** A grant to a group is written as one per member, and one to the organisation as one per first letter of its people's ids, since a pattern needs a prefix. On the fixture subset the plane then admits a fact to its asker exactly when the oracle answers, the owner's rule aside. A member who joins later would not hold such a grant.

**Consequence.** A grant to a group is a gap in the model, recorded for the lead; the row-level-security comparison (card GV46) should name it.
