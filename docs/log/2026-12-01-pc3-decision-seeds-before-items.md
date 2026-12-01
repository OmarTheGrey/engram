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
  - research/tests/test_pilot_design.py
  - research/analysis/wilson.py
supersedes: none
---

**What.** A pilot runs at seeds 1 to 3 when its share affords the minimum there; otherwise seeds are cut to 1 before items fall below the minimum, and a pilot still short is refused, never shrunk.

**Why.** The card asks whether seeds or items are cut first. The registered unit of analysis is the item: a rate's Wilson n counts items, and seeds only average within one, so items carry the interval's width and seeds go first.

**Result.** H1, H2 and H4 run three seeds; H3 runs one (39 states at one seed, against 13 at three); H5 is refused at one seed. `test_seeds_are_cut_before_items_fall_below_the_minimum` pins it.

**Consequence.** H3's spread across seeds comes from L3's three-seed variance pilot, not from the fault-set run.
