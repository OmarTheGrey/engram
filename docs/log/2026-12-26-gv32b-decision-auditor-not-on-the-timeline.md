---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV32b
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - packages/core/src/audit/report.ts
  - docs/tasks/GV33.md
supersedes: none
---

**What.** The review offered two readings for the timeline: show a membership change to its subject alone, or to the audit scope's members as well. The first is built; the audit scope reads every change through the policy history. A viewer's audit report keeps its counting version. A key's delegation mark is not compared, which the history's notes say, and card GV33 is given the point.

**Why.** One predicate serves the timeline, the scope diff and a signed viewer's report. A process may rename the audit scope, so the report would have to state it to be recounted by a verifier. No log held a membership change before this card, so no earlier report's count moves.

**Result.** An auditor loses nothing: history, its route and its tool show every change with its recorder.

**Consequence.** The inspector marks a policy change for its recorder and a membership change for its subject.
