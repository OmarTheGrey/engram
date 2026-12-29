---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/hits.ts
  - packages/core/src/db/postgres-worker.ts
  - docs/decisions/0076-a-guard-asks-its-reach-about-its-hits.md
supersedes: none
---

**What.** Closing the review's channels made a repeated guard on Postgres about five milliseconds slower, and the fix pass did not measure it.

**Why.** Every statement now carries clearance and withholds. Postgres plans each statement anew at each call, since none is prepared under a name (card GV21, for poolers), and these take longer to plan than to run.

**Result.** At 10,000 items, one partition: the reads took 4.1 ms before the card, 3.6 in its first build and 8.6 now; with their plans kept, 1.7. A served guard's median went from 11.0 to 16.5 ms. With one call in ten a write the means are level at 10,000 items, 21.0 and 19.9, and halved at 100,000, 79.9 and 41.4. SQLite keeps its plans.

**Consequence.** Keeping plans on a connection with no pooler would take back more than was lost. It changes ADR 0024, so it is proposed, not built.
