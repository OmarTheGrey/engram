---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: PC17
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/scripts/ablations.py
  - research/tests/test_ablations.py
  - research/scripts/perf_budget.py
supersedes: none
---

**What.** A latency cell kept only the requests that completed. Five quiet runs with 400 of 10,500 guards failed in each would have read `measured`, with a 99.9th percentile and no word of the failures (last recheck).

**Why.** The harness used to end a cell at a failed run; making every run removed that, and the hidden cells never had it. Card GV2's script already had the rule and was not followed.

**Result.** A cell with an errored request, or a denied write, is `errored`, and one with a request abandoned outside an overload `abandoned`: counts and no figure. A hidden guard answered with no time is counted too. The half stays partial, and its line, which the register shows, says how many cells are what. Tests hold each case in both kinds of cell.

**Consequence.** No timing had been taken, so no figure was wrong.
