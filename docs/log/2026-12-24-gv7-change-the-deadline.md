---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/text-index.ts
  - packages/core/src/plane/read-reason.ts
  - packages/core/src/db/db.ts
  - packages/core/test/property/deadline.test.ts
  - packages/server/test/deadline-route.test.ts
supersedes: none
---

**What.** Card GV7. `deadline_ms` on the guard, on the injected timer from the call's start: the time left bounds the lock wait (`Db.transaction`'s `waitMs`), the fetch's limit on the text index and the rank; never the filter. A lock not taken in time answers an empty context, rule `engram/guard/deadline`, no event, decision id null. `complete`, `cut` and a reason clause say where a call was cut. Every surface: the route, the miss rate, the CLI, `memory_guard`, the skill. The thirteenth invariant joins `make test-invariants`.

**Why.** ADR 0073 decision 5: a deadline that stopped only ranking could not keep its promise.

**Result.** No option in any preset; registered decisions unchanged. Pilot-run code edited: db.ts, sqlite.ts, postgres.ts, transaction.ts, plane/read.ts, read-reason.ts, plane.ts, contract.ts, routes.ts. Registered bytes: nineteen replays and the GateMem bench, zero new calls, 55 output files byte for byte against card GV6's.

**Consequence.** Cards GV22, GV25 and GV35 build on it.
