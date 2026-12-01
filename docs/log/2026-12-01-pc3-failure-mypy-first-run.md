---
date: 2026-12-01
author: claude-agent
type: failure
card: PC3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/pilot_design.py
  - "uv run mypy"
supersedes: none
---

**What.** `uv run mypy` failed on its first run with four errors: a check run's return type, a parts dict's value type, a sum over dicts, and a test comparing a tuple holding `pytest.approx`.

**Why.** The check run returns one dollar figure per estimate, not a nested dict, and the test compared a float through a tuple.

**Result.** The annotations were corrected and the test split into two asserts; mypy passes on 112 files, and the result's bytes did not change.

**Consequence.** None.
