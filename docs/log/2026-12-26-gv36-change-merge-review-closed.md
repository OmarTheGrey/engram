---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/gateway-lost.test.ts
  - packages/gateway/src/guard.ts
  - packages/gateway/README.md
supersedes: none
---

**What.** The review of the admission and lease lines found nothing that blocks and five small points, all closed.

**Why.** After a connection lost at a guard's commit the gateway said it was lost before the guard decided, while the log may hold the read.

**Result.** It now says the read may be on record. A test resets a real connection at that commit, once after the server applied it and once before: one read on record, then none, and the same answer. A second test kills an `engram gateway` process on SQLite and on embedded Postgres; the next one holds the lease at epoch 2 once the process has ended. Retry-After is asserted under `--noninterference`. The README says what the first question after a reconnection may lose, and that a request with no user text runs no guard.

**Consequence.** The gates start on this head, over card GV21's.
