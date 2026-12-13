---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC13
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/scripts/arms_cost.py
  - research/results/h1-cost.json
  - research/tests/test_arms_cost.py
supersedes: none
---

**What.** The first recount priced the instruction arm (C4) from H4's per-session cost, which card PC11's design computes at H4's condition, C5.

**Why.** Reusing a figure without reading what it was computed at; C4 shows the model every item it passes, allowed and denied, about four times C5's input (`measured`).

**Result.** 1.16 to 14.30 was reported where C4 gives 2.68 to 23.90; with the guard baselines at 1,000 items the programme's high would have been 150.07, over the ceiling, and every cap from E1 on about 9.60 too low.

**Consequence.** `gatemem_cost` prices any condition from its own measured tokens, and a test holds that it reproduces card PC11's H4 cost at C5; the guard baselines run 600 items.
