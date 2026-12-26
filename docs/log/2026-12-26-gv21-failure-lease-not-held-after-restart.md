---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/lease.ts
  - packages/server/src/workspace.ts
  - packages/core/test/db/lease-retake.test.ts
  - packages/server/test/lease-restart.test.ts
  - docs/postgres.md
supersedes: none
---

**What.** The second review ended every session of a server, as a database restart does. The server connected again and wrote on, but its lease's lock had gone with its session for good. `engram doctor` called the lease free, a second server was let in, and the healthy one was then refused every write.

**Why.** Reconnection covered the log's connection. The lease's, idle, was never asked again, and the tests cut it only to show the lease passes on.

**Result.** The holder takes its lock back under the same epoch with the first transaction on a new session, and by a check every ten seconds. Tests: all sessions ended, the lease's alone, another server in first, and a look cut short, which a first version of the fix took for a lease held.

**Consequence.** A window of at most ten seconds is stated in the run book (gv21-decision-lease-taken-back).
