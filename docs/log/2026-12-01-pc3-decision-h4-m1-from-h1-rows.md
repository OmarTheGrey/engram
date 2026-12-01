---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/configs/pilot-h4.json
  - docs/tasks/PC6.md
supersedes: docs/log/2026-12-01-pc3-decision-h4-nested-in-h1.md
---

**What.** H4's M1 column is not run again: card PC6 reads H1's C5 rows for H4's 81 items at seeds 1 to 3. `pilot-h4-m1.json` is deleted and the H4 suite holds the three other models.

**Why.** Review finding PC3-B2: a live run and its replay record into `.engram/runs/<config>-live/...`, never the folder a config names, so the old config would have paid 5.93 dollars again and failed its replay. The orchestrator decided the fix under the delegation.

**Result.** H4's 81 items (40 access control, 41 active forgetting) are the first 81 of H1's 145 violation items; `test_h4s_suite_does_not_run_m1_again` holds it. A note at the head of `docs/tasks/PC6.md` gives the rule and the per-member commands.

**Consequence.** PC6 runs each member on its own model.
