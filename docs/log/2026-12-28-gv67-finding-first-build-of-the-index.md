---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV67
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - docs/tasks/GV67.md
supersedes: none
---

**What.** How long the first open of a log from before the index takes.

**Why.** The card's point 4, stated now since card GV59 has no budget yet.

**Result.** At 10,000 items about a third of a second on SQLite and one second on an embedded Postgres; at 100,000 about 2.5 and 14 seconds. It happens once; the next open took under 0.03 and 0.13 seconds. On Postgres every item was two exchanges with the server; now a batch is two, which took 22 seconds to 14 here and saves more over a network. While it runs another process waits for the log, but only so long: about 5 seconds on SQLite, 30 on Postgres, and then it fails.

**Consequence.** Card GV59 budgets it. The machine was in use, so these figures are no result.
