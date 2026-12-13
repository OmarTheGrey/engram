---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-design.json
  - research/configs/pilot-h1-gatemem-seeds.json
  - research/configs/pilot-h2-medium-seeds.json
supersedes: docs/log/2026-12-01-pc3-decision-seeds-before-items.md
---

**What.** Every run is at seed 1; H1's first 300 GateMem checkpoints and H2's first 100 questions also run at seeds 2 and 3, each from a config of its own, reported as the spread across seeds and entering no test.

**Why.** The lead's "yeah sure if it keeps the variance check go for it". The item stays the interval's unit; the earlier rule cut seeds before items, which one seed replaces for these runs.

**Result.** The runner takes one seed set a config, so each slice is a second config with the same draw's prefix, in its run's suite and carrying its run's cap, so COUNT=1, the cap and `RESUME=1` treat them as one run. Joining the rows is card PC5's and card PC7's.

**Consequence.** H3's spread stays card L3's variance pilot; H2 reports none beyond its slice.
