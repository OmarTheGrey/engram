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

**What.** `make lint` failed after the review fixes: mypy found two errors in `compute`, where the new run-order list reused the name `order`, which already held H5's draw order of (stratum, id) pairs.

**Why.** The name was taken earlier in the same function; Python ran correctly, since the run order was assigned after the last use of the draw order, but the types clashed.

**Result.** Renamed to `run_order`; mypy passes on 114 files and the row regenerates to the same sha256, 413b3470.

**Consequence.** None.
