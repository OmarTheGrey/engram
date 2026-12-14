---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC13
chapter: design
pillar: research
hypothesis: H4
evidence:
  - docs/research/preregistration.md
  - docs/research/evaluation-plan.md
supersedes: none
---

**What.** The instruction arm on every H4 model (E1) runs condition C4, instruction with per-item metadata, not C3.

**Why.** The evaluation plan names "the instruction condition" without saying which. C4 is the instruction condition H1 tests against C5, and the guard-model baselines receive "the metadata the instruction arm has", which only C4 shows; C4 is also the stronger baseline, so the paired figure is not against a straw man.

**Result.** M1's instruction column is H1's C4 rows, run again by no one; the six members run 300 items each, 1,800 sessions, 1.16 to 14.30 billed dollars (`research/results/h1-arms-cost.json`). C3 on M1 is reported beside it from H1.

**Consequence.** Card PC14 writes the configs from the H4 member configs with only the condition and the items changed.
