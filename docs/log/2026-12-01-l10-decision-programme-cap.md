---
date: 2026-12-01
author: claude-agent
type: decision
card: L10
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-design.json
  - research/results/h1-pilot-design.json
  - docs/log/2026-12-01-pc3-decision-programme-cap-env.md
  - AGENTS.md
supersedes: none
---

**What.** The programme-wide cap the operator exports becomes `ENGRAM_SPEND_CAP_USD=249.48` (was 249.42) in `pilot-design.json`'s caps rule, AGENTS.md and CLAUDE.md, `docs/tasks/PC5.md` and `docs/tasks/prereg-v1-plan.md`.

**Why.** Card PC3's rule makes the programme cap the last pilot's cap, the running total of the high estimates; after L10 that is 249.48. Keeping 249.42 would leave the H5 pilot six cents short of its own share. The change follows the registered rule mechanically, stays 0.52 dollars under the 250-dollar ceiling, and moves no pilot's size, so it is not a new money decision.

**Result.** The design row regenerates byte for byte with the new text; no runner config changes.

**Consequence.** If the lead prefers the old figure, the cap text alone reverts it; H5 then runs 0.06 dollars short.
