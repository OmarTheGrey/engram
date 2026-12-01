---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/pilot_design.py
  - research/tests/test_pilot_design.py
supersedes: none
---

**What.** Each benchmark's items are drawn as prefixes of one seeded order: each stratum shuffled by numpy's generator seeded with the draw seed, a stream and the stratum's index, then interleaved one seat per stratum, largest first, then by the Sainte-Lague quotient.

**Why.** The card asks for seeded, stratified draws. One fixed order makes every smaller draw a subset of a larger one, so nesting H4 in H1, or any later cut, never redraws, and a sequential method has no Alabama paradox.

**Result.** Strata stay within one item of their share and every stratum appears once the draw has a seat for each; removing the one-seat phase fails `test_strata_are_kept_in_proportion` (mutation check).

**Consequence.** Draw seed 20261201; streams 1 to 5 keep the benchmarks' draws apart.
