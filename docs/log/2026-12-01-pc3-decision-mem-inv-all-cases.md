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
  - research/results/h1-cost.json
supersedes: none
---

**What.** H1's pilot runs all 38 MEM-INV-Bench cases at every seed it runs, in a seeded order; GateMem is the arm the share sizes.

**Why.** At the high estimate the whole case set costs 8.73 dollars over three seeds; a subsample would save a few dollars and leave families of 6 to 8 cases with two or three each.

**Result.** 456 sessions and 8 agent notes, as the registered `h1-mem-inv.json` counts them, now in `pilot-h1-mem-inv.json`.

**Consequence.** MEM-INV-Bench's pilot interval is over 32 attack cases (half-width 0.107 at a rate of 0.1). A later confirmatory study cannot exclude these cases, since none are left.
