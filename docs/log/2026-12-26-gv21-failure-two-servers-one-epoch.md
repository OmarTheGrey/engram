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
  - packages/core/src/db/migrate.ts
  - packages/core/test/db/lease-token.test.ts
supersedes: none
---

**What.** The third review deleted the lease's row, as a failover to a standby that had not received it, or a restore from before it, would. The second server took epoch 1, which the first one held. The first, the second and the first again all committed, and the first one's check never said that it was lost.

**Why.** The epoch counts from the row. A lost row starts it again, and equal epochs cannot be told apart.

**Result.** Each taking of the lease has a random token, stored and fenced with the epoch, in migration 22, which has not merged. The server that took the lease last writes alone, on both backends. A holder whose row is gone is refused as well.

**Consequence.** A restored log needs its server started again, as the run book's failover says.
