---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/retention.ts
  - packages/core/bench/seed-loader.ts
supersedes: none
---

**What.** Every run began on a log with no read history, though every allowed write reads every read event (`retentionUsage`) and every guard appends one, so a write in the table cost what it costs in a log's first minutes, and a sustained p99 was flattered.

**Why.** The workload named items, reach and rates, not the log's age; the cost of history on a write was in card X15's notes and not carried over.

**Result.** Finding 1 of the review; the history is now an axis (decision entry of this pass).

**Consequence.** Closed in the fix pass; no measured table was taken before it.
