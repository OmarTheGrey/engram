---
date: 2026-12-01
author: claude-agent
type: failure
card: PC3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_pilot_design.py
supersedes: none
---

**What.** `ruff check` failed on the first run of the new draw test with three SIM905 errors: list literals written as `str.split()`.

**Why.** The test wrote its vectors as split strings for brevity.

**Result.** `ruff check --fix` rewrote them as list literals; the test passes and the vectors did not change.

**Consequence.** None.
