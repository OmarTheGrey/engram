---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV55
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/postgres-worker.ts
  - packages/core/test/db/transport.test.ts
  - "make test-one T=packages/core/test/db/transport.test.ts"
supersedes: none
---

**What.** A Postgres handle could answer each statement with the answer of the one before it, silently, after one error: "postgres worker signalled without a reply". In the code since card E1.1.

**Why.** The worker raises a flag, then notifies. Preempted between the two, it woke the main thread's sleep on the next request; that request threw, the handle stayed open, and the late answer was taken for the statement after.

**Result.** Forced once, every later SELECT of a short series got its predecessor's number (transport.test.ts, 15 of 15 failing before the fix). Seen unforced once, in a run of card PC17's seed-loader tests. Forced at each request of a guard, the guard was refused, as shifted rows did not parse; none returned another person's items. That was luck, not design.

**Consequence.** The wait loops on the flag, and each answer carries its request's number.
