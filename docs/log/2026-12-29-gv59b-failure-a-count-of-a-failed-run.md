---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/run/bench.ts
  - packages/perf/test/harness.test.ts
supersedes: none
---

**What.** Two rows of the baseline had causes that were not theirs: `log rebuild#full` and `#fast` on SQLite, said to spend five seconds opening the log.

**Why.** Counted runs were beside each other. A rebuild holds the log's lock, so the others waited and failed, and the harness did not look at how a counted run ended.

**Result.** Both were taken again: 350,000 statements, most of the time in SQL. The review found the sign in fifteen more rows, whose counted call waited for another's write: 986 ms in `plane/importAsPerson`. Their statements and rows are right and their causes come from another run; only the time of `BEGIN` in the samples is the harness's. Now only what opens no log is counted beside others.

**Consequence.** Every run is judged, a time or not.
