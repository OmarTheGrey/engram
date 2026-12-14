---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV23
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/guard-stats.ts
  - packages/cli/src/commands.ts
  - research/configs/guard-quiet-limits.json
supersedes: none
---

**What.** `--slo` prints one row per percentile (served p50 and p99 against the level, each stage's p99 against its share), each "within the proposed level", "over the proposed level", "undecided: the bucket spans the limit" or "too few guards to say" (fewer than 2 for p50, 100 for p99). Above the rows: observed service times compared with card GV2's proposed level, not the registered measurement, which only card GV2's table judges under its workload, recorded calibration and confirmed quiet limits. Never "met".

**Why.** "Met" is card GV2's table's verdict; a live server's histogram has no calibration and no quiet limits. A row is judged by its bucket's bounds, so it never claims more precision than fixed buckets hold.

**Result.** Tests scan the route's, the CLI's and the tool's output for "met".

**Consequence.** The buckets include every budget boundary (2, 5, 8, 10, 15, 50 ms).
