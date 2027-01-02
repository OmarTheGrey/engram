---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: PC21
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - Makefile
  - research/analysis/freeze.py
supersedes: none
---

**What.** `make guard-baselines FIXTURE=1` would have been refused from the day a milestone existed.

**Why.** It always passed `--no-freeze`, which a recorded milestone refuses, and its config was not among the configs the freeze covers, which is refused too. No milestone ever existed, so nothing showed it.

**Result.** The flag is gone from every script and target, and the fixture's config is covered, as the judge check's already was.

**Consequence.** The freeze taken for `prereg-v1` leaves both fixture targets working.
