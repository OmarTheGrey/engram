---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/postgres-worker.ts
  - packages/core/test/db/reconnect.test.ts
supersedes: none
---

**What.** A network that went silent (no reset, no close) closed the served log's handle for good. The run book promised that no outage does.

**Why.** Every test cut a connection aloud. With no answer the client's backstop fired, which still closed the handle.

**Result.** No answer is now a lost connection, with the right doubt: the main thread ends the worker, its sockets with it, and the next call starts another. The handle still closes when a bare `SET` changed its session. A silent first host no longer keeps a reconnection from the second. Tests silence a proxy during a read, a transaction, a commit, a snapshot and a guard, and heal it.

**Consequence.** Such a call still blocks its process for the statement timeout and up to five seconds. Keepalives, 15 seconds idle, find most silent cuts between calls; loopback cannot show that.
