---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/smoke/gv2-guard-smoke.json
  - research/configs/perf-budget.json
  - docs/tasks/GV2.md
supersedes: none
---

**What.** The measured table was not taken. The machine was shared with other agents' test runs: the harness's own check found three to six other node processes before every run, and a CPU busy share from 8 to 24 percent against the 10 percent threshold. Only a smoke run was made (every size and backend, two runs of 200 guards a cell, SMOKE=1's arguments, one backend and size per `--append` call), into `research/smoke/`, marked not quiet in every cell and with no percentile in any (each cell insufficient or overloaded by the protocol's own rule). It is not a MANIFEST row and is not cited.

**Why.** The card's step 4 needs a quiet machine.

**Result.** The harness, its tests and its quiet-machine check are committed; the table is the orchestrating session's step (`make perf-budget MEASURE=guard`).

**Consequence.** Gate C's table waits on that run; card GV3 measures against it.
