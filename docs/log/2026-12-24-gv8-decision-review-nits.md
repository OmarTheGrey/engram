---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV8
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/withheld.ts
  - packages/core/src/plane/guard.ts
supersedes: none
---

**What.** Of the review's smaller points: the per-owner withhold lookup of the timeline, who-can-read and export (one seek per distinct owner) is kept; the lock window, hidden writes between resolve and the lock read whole, is now named in guard.ts and architecture.md; MEASURE=1's help says all three suites.

**Why.** Each per-owner statement is an index seek, correct because a row only covers its own person's items, and off the guard path; batching them would add a second statement shape for no claimed property. The window was already covered by the epoch decision's "number of hidden items, not hidden activity", but unnamed.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** A later card may batch the lookups if a measured caller needs it.
