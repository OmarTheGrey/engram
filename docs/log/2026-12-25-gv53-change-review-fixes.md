---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV53
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/doctor.ts
  - packages/cli/src/tools/local.ts
  - packages/server/src/workspace.ts
  - packages/server/src/contract.ts
  - packages/core/bench/guard.ts
  - packages/core/src/plane/batch.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** The independent review's points, closed. Blocking: normal over a server is a warning (gv53-failure-served-normal-ok); card GV54 written (gv53-failure-points-left-to-no-card). Smaller: an unanswered GET /viewer said as such; `batchStats` said to be in process only; a deadline cell counts the questions left out (`unpaired`); a test through a real server. Found on the way: gv53-failure-durability-from-the-flag.

**Why.** The bar of 2026-12-25: every goal line shown through the surface used, no defect passed on without a card.

**Result.** Pilot-run code edited: packages/core/src/plane/batch.ts (a comment). Registered bytes: unchanged; no decision, no read path and no run's code moved, since research runs open their logs without the opener.

**Consequence.** GET /viewer's `durability` gains the values memory and other before it is released.
