---
date: 2026-12-01
author: claude-agent
type: change
card: PC1
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/results/h2-cost-table.json
  - docs/research/preregistration.md
  - docs/tasks/prereg-v1-plan.md
supersedes: none
---

**What.** After merging card PC3's follow-up (#199, #200), every pilot figure was read again: total 16.83 to 249.86, caps H1 31.44, H4 35.41, H2 85.37, H3 117.19, H5 249.87, H1 3.58 to 31.43 at seed 1, H4 0.38 to 3.97 on 39 items, H5 9.45 to 132.67, sensitivities 588.66 and 292.87.

**Why.** The follow-up wrote in three of the lead's answers and resized the design under the same rules.

**Result.** The pilot section, each pilot paragraph, the runbook and the register's needs carry the new values; H2 and H3 did not move but for their caps; the exported cap is `ENGRAM_SPEND_CAP_USD=249.87`.

**Consequence.** `test_pilot_design.py` holds the runbook's cap; it passes, 272 tests.
