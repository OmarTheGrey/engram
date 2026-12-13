---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/tasks/PC18.md
  - research/analysis/h1.py
  - docs/research/preregistration.md
supersedes: none
---

**What.** Card PC18 let the tables' wiring land after the `prereg-interim` tag as a logged deviation.

**Why.** The registration was treated as separable from the code that computes it, while `research/analysis/h1.py` still decides with the five-hypothesis Holm, the bound 5p and Wilson intervals, with tests asserting it.

**Result.** The analysis code fixed at the tag would not have held the registered analysis.

**Consequence.** Card PC18 merging is a pre-tag condition of `prereg-interim`, in the pre-registration, the roadmap and cards PC12 and PC18; no interim run starts before it.
