---
date: 2026-11-28
author: claude-agent
type: decision
card: E2.15
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/oracle.ts
  - packages/core/test/unit/oracle.test.ts
supersedes: none
---

**What.** A close keeps the item's provenance only when the gate lands it at the item's own status; a close a review rule or the injection screen demotes to a candidate is a new candidate, recorded at the closer's provenance.

**Why.** The orchestrator's decision on review finding 1: the plane compared the caller's input and the oracle's `isClose` the recorded item, status included, so under the floor a demoted close was a violation to one and not the other.

**Result.** A co-holder's close of an active team fact under the twin profile (team requires review) lands as a candidate recorded as his, and the reason says nothing of a kept provenance; the oracle unit case judges such a close by the floor. Dropping the status condition fails 1 of 14.

**Consequence.** Plane and oracle read a close alike.
