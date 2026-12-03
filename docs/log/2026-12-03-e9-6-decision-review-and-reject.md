---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.6
chapter: design
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/plane/procedures.ts
  - packages/ui/src/Procedures.tsx
supersedes: none
---

**What.** A viewer who does not own a procedure presents its replay as a reviewer (`review: true`, core's `review` field); Reject is the approval queue's refusal, offered only where core's `may_decide` is true; otherwise the screen says the procedure stays a candidate and writes nothing.

**Why.** ADR 0026 lets an owner present the replay they ran and asks a reviewer of anyone else; ADR 0053 routes a review and makes refusal an approver's act. No other way to reject a candidate exists in the plane.

**Result.** A core test shows a reviewer off the route refused under `engram/approval/route` and one on it admitting.

**Consequence.** In the fixture's person scope nobody may reject; the owner leaves it a candidate.
