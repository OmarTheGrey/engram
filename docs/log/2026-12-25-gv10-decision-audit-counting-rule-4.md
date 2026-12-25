---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/audit/report.ts
  - packages/core/test/unit/audit/report.test.ts
supersedes: none
---

**What.** A viewer's audit statement is counted by rule 4: rule 3, with an item above the viewer's clearance (its labels at the head, for a read declaring no purpose) kept from the viewer as a withheld item is, so none of its events is counted. Verification recounts by the rule a report names, so earlier reports still verify. The operator's whole-log report is unchanged.

**Why.** The viewer's counts were built from the withholds alone, so a viewer below a clearance learnt how many events touched items it may not read. Versioned as card GV49 versioned rule 3.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). Under a policy without clearance, rules 3 and 4 count alike.

**Consequence.** The kit's audit statement pairs hold under clearance.
