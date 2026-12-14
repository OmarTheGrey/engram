---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/serve.ts
  - packages/core/bench/guard.ts
supersedes: none
---

**What.** The served setup was not engram serve's: no background adoption ran, though serve runs a pass every 60 seconds on the main thread, and the decision export ran inside every timed request, though serve has it off by default.

**Why.** The harness copied listen() and missed what the opener starts around it.

**Result.** Finding 6; the adoption runs with the workload's store, its passes timed, and a paired probe measures the export.

**Consequence.** Closed in the fix pass; no measured table was taken before it.
