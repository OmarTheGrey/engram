---
date: 2026-12-14
author: claude-orchestrator
type: change
card: PC13
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/research/evaluation-plan.md
  - research/results/h1-interval-coverage.json
supersedes: none
---

**What.** Three sentences after the last review of card PC13, which found it fit to merge.

**Why.** The review reran the coverage simulation with its own generator and agreed with it on the grid. Just outside the grid it measured the registered bound at 0.924 over 2,000 trials, for the team-memory benchmark's shape at a rate of 0.002 with a correlation of 0.7. Two sentences still described the cluster bootstrap as the interval a rate carries.

**Result.** The pre-registration's Intervals field states the grid's limit and that off-grid figure, and says a rate below 0.005 on that benchmark is reported with its count and the bound. The interim reporting line and the evaluation plan's method section name the bound. `make lint-docs` and the pre-registration's tests pass.

**Consequence.** The bound is claimed for the simulated grid only.
