---
date: 2026-12-01
author: claude-agent
type: finding
card: E8.8
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/approvals.ts
  - packages/core/src/visible.ts
supersedes: none
---

**What.** An approver cannot see what they approve on any surface: the queue carries no content and a candidate is withheld from reads and from the events timeline.

**Why.** Found while building the inspector's queue; showing it is a disclosure rule, so it is core's to add.

**Result.** Today a reviewer approves by id; the owner and the writer see their own candidates nowhere either.

**Consequence.** Proposed for core: Plane.approvals gives a request's item, through disclosedItem, to an actor whose may_decide is true. It needs no schema change.
