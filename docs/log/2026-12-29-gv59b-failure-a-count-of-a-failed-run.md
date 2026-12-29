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

**What.** Two rows of the baseline had a cause that was not theirs: `log rebuild#full` and `#fast` on SQLite, said to spend five seconds opening the log and to run six statements.

**Why.** Runs that count and profile were beside each other. A rebuild holds the log's lock, so the others waited their five seconds and failed, and the harness did not look at how a counted run ended.

**Result.** Whole-log work is counted by itself, and a counted run that ends wrongly gives no counts and says so. Both cells were taken again: 350,000 statements, most of the time in SQL. No other row had the sign, an opening over a second or a profile far from its time.

**Consequence.** A run that is never a time is judged all the same.
