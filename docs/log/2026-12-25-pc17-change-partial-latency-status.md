---
date: 2026-12-25
author: claude-orchestrator
type: change
card: PC17
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/scripts/ablations.py
  - research/tests/test_ablations.py
supersedes: none
---

**What.** The latency half's status is `partial` until every cell is settled, and `cells_by_status` counts the cells by status. Before, one arm's samples made the whole half `measured` (independent review).

**Why.** The run is taken in parts, an arm at a time, so a file holding some arms is the ordinary case.

**Result.** A cell is settled when it is measured, or when its arm was run and overloaded: that is the arm's outcome at the registered rate, and it gives no figure. A cell not measured, not quiet or short of samples leaves the half partial. A test takes the half through each state.

**Consequence.** The index arm may well overload at the largest size; the half can still be complete, and says how many cells hold a figure.
