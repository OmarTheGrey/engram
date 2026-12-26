---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - patches/postgres@3.4.9.patch
  - packages/core/src/db/postgres-worker.ts
  - packages/core/test/db/pg-proxy.ts
  - packages/core/test/bench/guard-round-trips.test.ts
  - packages/server/test/round-trips.test.ts
supersedes: none
---

**What.** The card's review found "three round trips a guard" false on the wire. A TCP proxy counted 36 exchanges for a warm guard where the backend's own count said 3.

**Why.** The tests counted messages between the main thread and its worker. postgres.js 3.4.9 has the server describe every unnamed statement that has parameters, and waits, before it sends the values, so nothing was pipelined.

**Result.** One condition of the driver is patched. The proxy now counts 3 exchanges a warm guard, at the plane and at the served route, and 2 for a transaction of 200 inserts of 8 MB in all; without the patch 36, and 402 for the inserts (400 KB then). `max_pipeline` and the socket's buffer were each shown to split a large batch at the driver's defaults (3 instead of 2).

**Consequence.** A claim about a network is counted on a network.
