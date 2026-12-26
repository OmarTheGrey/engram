---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres-worker.ts
  - packages/core/test/db/reconnect.test.ts
supersedes: none
---

**What.** The file `reconnect.test.ts`, run once more, failed with "the Postgres worker failed: write CONNECTION_DESTROYED" where a refused replica was expected. Any reconnection whose time ran out at the wrong moment ended the whole worker, which before this fix pass closed the handle for good.

**Why.** postgres.js asks each new connection for its array types by itself, in a promise it does not hold. Giving the link up while it waits rejects that promise, and the worker took every unheld rejection as its own failure.

**Result.** `fetch_types: false`: no statement of the log answers with an array, and each connection starts with one exchange fewer. A connection's error no one holds no longer ends the worker. A test gives a reconnection up at thirteen moments of its start; it failed before.

**Consequence.** A failure on a loaded machine is read before it is called load.
