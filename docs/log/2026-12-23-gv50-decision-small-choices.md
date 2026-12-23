---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/withheld.ts
  - packages/core/src/policy/person-acts.ts
  - packages/core/src/db/statement-cache.ts
  - packages/core/src/receipt.ts
  - packages/cli/src/audit.ts
supersedes: none
---

**What.** (1) The withhold widen check is a plane refusal beside `planeRefusal`, not in `evaluateWrite`: it needs the log's rows. (2) A move reads the log's head first, since the write path's head is a seq that leaves the withhold mark stale. (3) The offboard plan counts the person scope's items by its index and names each role. (4) The statement cache holds 256 texts. (5) A pre-chain body at version 2 counts as labelled: stating a limit that may not apply is the safe side. (6) Verify requires the key only where a recount could need it.

**Why.** The lead's delegation of 2026-12-03; each is the narrowest change that closes its item.

**Result.** Recorded here.

**Consequence.** None beyond each item.
