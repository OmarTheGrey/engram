---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/results/h1-arms-cost.json
  - docs/tasks/PC19.md
supersedes: none
---

**What.** Card PC11's cumulative caps (H1 21.30, H4 46.21, H2 52.99, H3 61.03, H5 70.21) assume the five runs alone in the order H1, H4, H2, H3, H5, while the registered paid order puts six arms between them.

**Why.** Every cap sums every ledger under the spend root, so once E1 and E2 have spent, H2's cap of 52.99 is already passed and H2 would be refused, and H3's and H5's likewise.

**Result.** The recount gives each run's cap in the registered order: E1 60.51, E2 88.58, H2 95.36, E7 97.44, E3 122.65, E5 123.12, E6 123.25, H3 131.30, H5 140.47 (`caps_in_run_order`); H1's and H4's equal card PC11's. No config was changed here.

**Consequence.** Card PC19 recaps the paid configs and the programme cap before the paid window.
