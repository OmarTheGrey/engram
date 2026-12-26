---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV53
chapter: implementation
pillar: research
hypothesis: H2
evidence:
  - research/analysis/h2.py
  - research/tests/test_h2_coprimary.py
supersedes: none
---

**What.** H2's table schema becomes `h2-table/2`, since card PC20 added `registered_readings` to it.

**Why.** Card PC20's final review asked whether an additive key should bump the version before any table is written. No h2 table has been written, so the bump costs no committed result, and a reader can tell a table that names its registered readings from one that cannot. H1's table took the same course (`h1-table/3`). Under the lead's delegation of 2026-12-03: "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me".

**Result.** `research/analysis/h2.py` states the version and why; the two tests that name it follow.

**Consequence.** The interim table, when written, carries version 2.
