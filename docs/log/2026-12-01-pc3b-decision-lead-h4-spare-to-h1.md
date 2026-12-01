---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/configs/pilot-design.json
  - research/results/h1-pilot-design.json
  - docs/tasks/lead-decisions.md
supersedes: docs/log/2026-12-01-pc3b-finding-h1-at-its-minimum-checks.md
---

**What.** The lead answered on 2026-12-01: "H4's spare share to H1". The split becomes H1 146.02, H2 50, H3 25, H4 3.98, H5 25 (`split`, with its source in `split_source`).

**Why.** Under the rule, funding H5's three-seed replay left H1 at its minimum at one seed while 21.03 dollars of H4's share went unspent, since H4 draws inside H1's items at H1's seeds.

**Result.** H1 runs 216 GateMem items (145 violation) and all 38 MEM-INV-Bench cases at seed 1, with the smoke run and B1; its violation half-width at a rate of 0.1 is back to 0.049. H4 keeps 39 items at seed 1. Total 249.86 high.

**Consequence.** The money question is closed.
