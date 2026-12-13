---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - research/configs/guard-workload.json
supersedes: none
---

**What.** The quiet check counted node processes, which the launching agent's own siblings always failed, and judged CPU as an all-core mean, which let about three of 32 cores be busy; the harness's own CPU was not subtracted and the result kept only a boolean.

**Why.** The check was written from card X15's note on node processes, not from what contends with the server.

**Result.** Finding 3; quiet is now others' CPU in cores, each cell's figures in the result.

**Consequence.** Closed in the fix pass; no measured table was taken before it.
