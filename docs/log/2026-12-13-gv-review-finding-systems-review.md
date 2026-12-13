---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GOVERN-PLAN
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/before-read.ts
  - packages/core/src/db/db.ts
  - packages/core/src/db/postgres.ts
  - research/results/h2-perf-budget.json
supersedes: none
---

**What.** The systems review found that the plan's service level could not be missed and that its deadline acted on the cheapest stage.

**Why.** A latency claim must be able to fail.

**Result.** Checked against the files, each held: a read returns every admitted candidate outside the core pipeline and writes an explanation row for each under the lock (`read.ts`); the served read adopts the whole store scope first (`before-read.ts`); the lock wait is the backend's (5 s, 30 s), outside the deadline; the Db contract has no read snapshot; a lost Postgres connection closes the Db; samples were 30 to 50 calls on a machine at 51 percent load, and 100,000 items would take about 16 hours to load (`h2-perf-budget.json`); caches were keyed by a head every read moves.

**Consequence.** Cards GV1, GV2, GV5 to GV8, GV21 and GV22 amended; the plan's rules 5 and 6 corrected.
