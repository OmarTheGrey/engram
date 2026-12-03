---
date: 2026-12-03
author: claude-orchestrator
type: decision
card: E9.9c
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** Card E9.9c's amendment to ADR 0049 is accepted under the lead's delegation: `Plane.changeGrants` refuses adding a live grant to an item whose last activation was its owner's own acceptance while the screen or a content guard, under the policy in force, would hold it (rule `engram/grant/held-review`).

**Why.** The delegation of 2026-11-28 covers amendments that contradict no accepted decision; this closes review E99B-1's gap and keeps ADR 0034 decision 4 (a grant change never changes status). The review found one important gap (the last-activation reading untested), fixed with a unit case and invariant 2's fifth run; the oracle and invariants additions had a second review and the orchestrator checked the fix pass changed only the fifth run.

**Result.** The amendment's status line names this acceptance.

**Consequence.** The lead may overturn it; the accept-then-grant release would then reopen.
