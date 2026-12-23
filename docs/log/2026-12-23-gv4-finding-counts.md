---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/count.test.ts
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/test/property/principal-snapshot.test.ts
supersedes: none
---

**What.** Statements and rows returned per call, medium preset, card X15's workload on SQLite. An allowed write: 18 statements (17 before), the epoch's upsert. A read on a fresh handle builds its snapshot: 23, as before. A served read: 22, and none of its reach rows (100 fewer rows at 100 items, 2,000 fewer at 2,000). An offboarding: 63 (58), five reach-changing appends. Over the property's SQLite runs, 169 reads were served and 185 rebuilt after a change.

**Why.** The resolve stage reads a snapshot instead of the projection.

**Result.** `count.test.ts` and `consent-counts.test.ts` assert these.

**Consequence.** No latency is measured here. The committed plane-overhead samples behind `research/results/h2-perf-budget.json` record statements per call, which `make perf-budget CHECK=1` requires equal, so that check refuses until a `MEASURE=1` rerun (backlog); `make perf-budget` still reproduces the row.
