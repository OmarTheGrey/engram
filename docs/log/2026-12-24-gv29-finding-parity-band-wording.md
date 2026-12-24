---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV29
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/perf-budget.json
  - docs/research/preregistration.md
  - docs/tasks/GV29.md
  - Makefile
supersedes: none
---

**What.** Two documents outside this card's paths disagree with it in words. `research/configs/perf-budget.json`, `guard.parity.why`, says the parity band "is set by the first measured run's rerun (a decision entry)", and `guard.tolerance.why` says the same of the rerun bands, while P10 fixes the band at 1.5 for the judged run and lets a rerun only narrow it. Separately, card GV29's Guard names "the 14 configs" of `RUNNER_FIXTURES`; the Makefile now lists 19.

**Why.** Found by the review of card GV29 and while rereading the guard.

**Result.** Neither changed here: the config is outside card GV29's paths, and a card's Guard is its specification, not its builder's to rewrite. A widened band would still fail `test_card_gv29s_numbers_are_read_from_their_configs`, since P10's text must equal the config's value.

**Consequence.** Card GV30, or the card that next touches `perf-budget.json`, aligns `guard.parity.why` (and `guard.tolerance.why`) with P10.
