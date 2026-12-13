---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/pilot_design.py
  - research/results/h1-pilot-design.json
  - research/tests/test_pilot_design.py
supersedes: none
---

**What.** With every run sized by the lead, the design no longer reads card PC3's split; each run's share is its high estimate and the rest of the 150-dollar ceiling is a named reserve.

**Why.** The lead's "i want to keep total spend under 150$ ideally"; the orchestrating session asked for a reserve no run may spend.

**Result.** `design()` takes `sizes`; a fixed size is checked against its population, seed options and minimum and refused otherwise. Total high 99.22, reserve 50.78 (`total.high`, `reserve_usd`); caps are the running totals in run order, so no cap reaches the reserve.

**Consequence.** The split stays in the config as PC3's record of 250 dollars.
