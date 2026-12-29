---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/plane/hits.ts
supersedes: none
---

**What.** A guard could save another 1.3 to 1.9 ms on Postgres by keeping the read of the items it returns.

**Why.** That read goes in the guard's second exchange and is planned at each call. The rule allows names in the first exchange alone, where undoing is simple.

**Result.** The review took the figures. By reading, that exchange too comes before anything is written, so a lost name could undo the transaction and have the decision made again unnamed. That is more than sending one begin again, since the plane has read and judged by then, and its ids and times would have to be the same the second time.

**Consequence.** Not built. The coordinator decides after the judged cell shows whether it is needed.
