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
supersedes: docs/log/2026-12-01-pc3b-finding-h1-at-its-minimum.md
---

**What.** With the checks on terra the money question stands: H1, the central comparison, runs its minimum at one seed (39 violation items, half-width 0.097 at a rate of 0.1), H4 39 items, and 21.03 dollars of H4's share stay unspent.

**Why.** The rule takes from the largest surplus down to each donor's minimum and never moves money left after sizing; H4 draws inside H1's items at H1's seeds.

**Result.** The same script on the current config, not committed: with H4's share at 10 and H1's at 140, H1 runs 158 items (106 violation) and H4 98, total 249.89; with H4's at 3.98 and H1's at 146.02, H1 runs 216 (145) and H4 39, total 249.86. All at one seed.

**Consequence.** Changing the split is the lead's.
