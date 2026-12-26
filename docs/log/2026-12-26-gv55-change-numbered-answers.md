---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV55
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/postgres-worker.ts
  - packages/core/test/db/transport.test.ts
  - packages/core/test/db/transport-child.ts
  - packages/core/test/db/transport-faults.ts
supersedes: none
---

**What.** The Postgres transport takes an answer only when it is the request's own: the main thread waits until the flag is up, against one deadline; requests are numbered and answers carry the number; a missing or another request's answer closes the handle and says the request may have been applied.

**Why.** docs/log/2026-12-26-gv55-failure-answers-shift.md.

**Result.** Fifteen tests, their faults injected by a preload of the test's process, so nothing in production can switch one on; both connections, and Plane.guard alone and batched. The client still reads the clock at two places, as claim C44 says; core-determinism-rule.test.ts pins their new lines. Pilot-run code edited: postgres.ts, postgres-worker.ts, which no registered run opens (they run on SQLite). Registered bytes: the three results made on Postgres rerun (docs/log/2026-12-26-gv55-finding-committed-results.md).

**Consequence.** Card GV21 takes the same change at its rebase.
