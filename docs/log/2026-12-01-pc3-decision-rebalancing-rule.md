---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-design.json
  - research/results/h1-pilot-design.json
  - research/tests/test_pilot_design.py
supersedes: none
---

**What.** Before sizing, a pilot below its minimum's high cost takes the difference from the others, largest surplus over its own minimum first, no donor below its minimum; a conditional pilot neither gives nor receives; a share left over after sizing stays unspent.

**Why.** The card leaves the rebalancing open. Taking from the largest surplus touches the pilot that loses least in interval width; keeping H5 out stops money moving to a design the lead has not approved.

**Result.** One move: 6.77 dollars from H1 to H3, which then reaches its 39 states. 25.49 dollars stay unspent (H5's 25 and the remainders of sizing).

**Consequence.** If H5 should be funded, the file's `if_conditional_pilots_funded` gives the sizes under the same rule: H1 then 127 items, H5 20 tasks, 249.51 high.
