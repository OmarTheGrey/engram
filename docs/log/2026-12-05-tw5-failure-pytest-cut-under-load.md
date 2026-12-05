---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW5
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_pilot_design.py
  - "uv run pytest research/tests -q"
supersedes: none
---

**What.** The review fix pass's first run of `uv run pytest research/tests -q` was cut off before it finished, with no failure.

**Why.** The machine was running other agents' reproductions; the run sat past 30 minutes at test 1,048 of 1,311, `test_pilot_design.py::test_the_committed_design_is_what_the_script_computes`, and the background shell that held it ended first.

**Result.** Run again on its own: 1,311 passed in 788 seconds, that test alone 560 seconds (`--durations=5`). It reads no file this card changed.

**Consequence.** None.
