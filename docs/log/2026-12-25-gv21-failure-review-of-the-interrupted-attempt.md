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
  - packages/core/src/db/lease.ts
  - packages/core/test/db/reconnect.test.ts
  - packages/core/test/db/single-writer.test.ts
supersedes: none
---

**What.** Reading the interrupted attempt's code before finishing it found eight faults its tests missed, each now a test seen to fail first:

- an outage longer than the client's backstop closed the handle for good;
- a reconnection could land on a replica;
- a snapshot begun by hand (`engram log verify --projection`) could go on in a new session;
- a url naming several hosts used only the first;
- a transaction held every write, unbounded;
- a connection lost during `COMMIT` claimed nothing was committed;
- `engram doctor` took a lease on another database of the server for this log's;
- a stale server's write outside a transaction was not fenced.

**Why.** The first tests cut one connection once, at a moment they chose.

**Result.** All fixed in `postgres.ts`, `postgres-worker.ts` and `lease.ts`; the two files pass.

**Consequence.** A reconnection test needs an outage, not only a cut.
