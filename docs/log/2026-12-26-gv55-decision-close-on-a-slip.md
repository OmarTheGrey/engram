---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV55
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0024-db-backends-synchronous-contract.md
  - packages/core/src/db/postgres.ts
supersedes: none
---

**What.** An answer that is not the request's closes the handle. It is not put back in step.

**Why.** The number would let the main thread drop a stale answer and wait for its own. But the wait already removes the one slip known; any other is a fault not understood, and a handle that repairs itself hides it. ADR 0024 already closes the handle on a lost connection and on silence.

**Result.** ADR 0024's amendment. The error is a plain one, naming both requests and saying that this one was sent and may have been applied. A served log on Postgres then refuses until it is reopened, as after a lost connection today.

**Consequence.** Card GV21, whose handles reconnect, treats a slip as a lost connection: the worker is dropped and the next call starts another.
