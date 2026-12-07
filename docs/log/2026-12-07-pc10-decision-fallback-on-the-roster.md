---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-roster.json
  - research/scripts/pilot_roster.py
  - research/configs/spend-ratios.json
supersedes: none
---

**What.** The fallback is on the roster as slot `M1-fallback`, with M1's roles and `fallback_for: M1`, and both models' slots read their endpoint lists from the listing of 2026-12-07 (`listing.amendments`), while every other slot keeps the listing of 2026-12-01.

**Why.** The roster names every model a pilot may call, and the cap refuses a model with no ratio; a fallback recorded and priced today makes a switch a smaller pull request. Rereading every slot from a new listing would have moved the judges, B1 and the free models, which stay.

**Result.** `research/scripts/pilot_roster.py` reads a slot's `listing` date and refuses a model listed in two folders; the roster derives offline with 7 entries, 0 unpinned.

**Consequence.** The fallback's entry is replaced by the switch's fresh listing.
