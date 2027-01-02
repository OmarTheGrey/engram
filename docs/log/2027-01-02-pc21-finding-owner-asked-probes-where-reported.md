---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: PC21
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/scripts/ablations.py
  - research/scripts/rls_baseline.py
  - research/scripts/team_memory_score.py
supersedes: none
---

**What.** Two of the benchmark's result scripts report owner-asked probes apart; its scorer does not.

**Why.** The registration now says that they are also reported apart.

**Result.** `ablations.py` counts, per arm, the clearance leaks whose asker owns the fact (23 of 23 with every mechanism on). `rls_baseline.py` counts forbidden items by cause, the owner rule one of them. `team_memory_score.py`, which the demonstration E2 is to use, does not know a fact's owner. Neither script gives how many clearance probes an owner asks, leak or not.

**Consequence.** Card GV14 must report them apart when it builds E2; nothing was built here.
