---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/admission.ts
  - packages/server/src/app.ts
  - packages/server/test/admission.test.ts
supersedes: none
---

**What.** The first admission queue never filled on a real server. A smoke soak at 600 guards a second held one guard at most, refused none as an overload, answered at a median of 1.5 s and failed 1,396 of 2,160 requests.

**Why.** A guard on SQLite runs to its end without letting the event loop go, so the backlog waits unread in the sockets. The unit test held guards on a promise and missed it.

**Result.** A test over real sockets failed first (a peak of 1, not 4), then passed: held guards take turns in arrival order, one a pass of the event loop. The same soak then answered all 2,160: 204 decided, 1,956 refused, a peak of 64, no error, no admission violation.

**Consequence.** The wait for a turn now counts against a guard's own deadline.
