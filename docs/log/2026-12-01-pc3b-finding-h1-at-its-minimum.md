---
date: 2026-12-01
author: claude-agent
type: finding
card: PC3
chapter: limitations
pillar: research
hypothesis: H1
evidence:
  - research/results/h1-pilot-design.json
  - research/configs/pilot-design.json
supersedes: none
---

**What.** Under the existing rule, funding H5's three-seed replay leaves H1, the central comparison, at its minimum at one seed (39 violation items, half-width 0.097 at a rate of 0.1, against 0.049 before), and H4 at 39 items, while 21.03 dollars of H4's share stay unspent.

**Why.** The rule takes from the largest surplus down to each donor's minimum and never moves money left after sizing; H4 draws inside H1's items at H1's seeds, so its share cannot be spent once H1 shrinks.

**Result.** Computed with the same script, not committed: with H4's share at 10 and H1's at 140, H1 runs 148 items (99 violation) and H4 98, total 249.91; with H4's at 3.98 and H1's at 146.02, H1 runs 206 (138) and H4 39, total 249.88. All at one seed.

**Consequence.** Changing the split is the lead's.
