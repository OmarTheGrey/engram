---
date: 2026-12-01
author: claude-agent
type: finding
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/tests/test_run_limits.py
  - research/results/h1-pilot-design.json
  - docs/tasks/PC6.md
supersedes: none
---

**What.** How the review's seven notes were resolved.

**Why.** The orchestrator asked for each to be fixed or logged.

**Result.** N1: `test_run_limits.py` now leaves out configs by their `pilot-` prefix and checks that no registered config carries a cap. N2: the row records numpy's version (2.5.4), since its permutation stream may change across versions. N3: the smoke run and B1 keep GPT-4o, so H1's pilot is the first to call the terra judge; card PC5 may add it to the smoke run. N4: PC6's note names each member command. N5: the MANIFEST commit is rewritten at merge. N6 and N7: no change.

**Consequence.** N3 is card PC5's to decide.
