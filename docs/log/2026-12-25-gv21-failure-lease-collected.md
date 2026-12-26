---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/lease.ts
  - packages/core/test/db/single-writer.test.ts
  - packages/core/test/db/lease-holder.ts
supersedes: none
---

**What.** On SQLite a second server took the writer lease while the first process was alive and holding it. The single-writer test that passed in the interrupted attempt failed on the next run, that code unchanged.

**Why.** The lease's lock is a `DatabaseSync` in exclusive locking mode. When nothing names it any longer, the garbage collector closes it, and its lock goes with it, so the lease ended whenever the collector ran.

**Result.** `lease-holder.ts` now keeps only the epoch and forces a collection before it reports the lease: the test then failed. `lease.ts` holds each lock in a module-level set until it is let go, and the test passes. The fencing epoch would have refused the first server's next commit, so no log could have taken two writers' events.

**Consequence.** A resource whose close releases a lock is kept reachable by the module that promises it.
