---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/server/src/contract.ts
  - packages/server/src/guard-stats.ts
supersedes: none
---

**What.** Deadlines from 0 to 60,000 ms; 0 is allowed and returns an empty context at once. The lock wait is never longer than the backend's own (5 s, the statement timeout). A missed lock answers decision_id null and policy_id `engram/guard/deadline` (the contract's decision_id becomes nullable; `Plane.guard` without a deadline keeps a non-null type through an overload). `cut` holds rule, stage, fetched and ranked; `complete` is false exactly when `cut` is set, a fetch cut at the plane's own limit included (rule `engram/guard/fetch-limit`). A guard with a deadline takes the single path under the batch option. Late means served beyond the deadline plus 5 ms.

**Why.** The lead's words of 2026-12-13, as above. Each keeps a cut call honest without breaking a client.

**Result.** Contract, route, statistics and kit updated.

**Consequence.** Card GV22 counts its overload beside the deadline.
