---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/diff.ts
  - packages/core/test/unit/diff.test.ts
supersedes: none
---

**What.** Both sides are judged with the viewer as it asks now and the policy the plane holds now; only the items, their status, ttl and validity windows are taken as they stood at each point.

**Why.** The log keeps no history of memberships or of the policy (the harness supplies an actor's memberships on every call; events carry only a policy id), so rights then cannot be rebuilt. For a member the scope rule is the same at both points; judging grants then would let a revoked grant bring back content, which card RV5 refuses for reads.

**Result.** A member who joined after the first point sees it as a member, as its timeline already shows the scope's older events.

**Consequence.** A policy change between the points is not reflected; the diff says what today's rules admit at each point.
