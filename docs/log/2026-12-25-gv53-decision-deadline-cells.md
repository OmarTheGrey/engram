---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV53
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - packages/core/test/bench/guard-deadline.test.ts
  - Makefile
supersedes: none
---

**What.** Card GV2's harness gains card GV7's deadline cells (`--deadlines 5,10,20`, `make perf-budget MEASURE=deadline`). Each asked guard is sent once without a deadline and once with each, the order rotated; a cell gives the recall, the guards cut and the share answered late.

**Why.** Pairing on one log makes the recall a property of the deadline alone. The text index is the default because only its fetch takes a limit from the time left. The samples go under .engram/ with no verdict: card PC16 judges the curve. Under the lead's delegation of 2026-12-03: "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me".

**Result.** Tested at 1,000 items on SQLite and embedded Postgres: a deadline of 0 recalls nothing, one of a minute everything.

**Consequence.** The measured run stays in the backlog, now with a command.
