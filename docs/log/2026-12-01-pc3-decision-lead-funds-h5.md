---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: H5
evidence:
  - research/configs/pilot-design.json
  - research/results/h1-pilot-design.json
  - docs/tasks/lead-decisions.md
supersedes: docs/log/2026-12-01-pc3-decision-h5-conditional.md
---

**What.** The lead answered the design's money question on 2026-12-01: "Fund H5 from H1". The config marks H5 `funded`, so it takes part in the rebalancing rule like the other pilots, and stays conditional on card H5P's approval and the H5 harness card.

**Why.** H5's minimum cost more than its 25-dollar share at the high estimate; the question went to the lead as a money question (`docs/log/2026-12-01-pc3-finding-h5-not-affordable.md`).

**Result.** With the simulator the lead also changed the same day, H5 takes 35.15 dollars from H1 and runs its minimum, 20 airline test tasks at seed 1, 4.30 to 60.15. H1 keeps 216 GateMem items (145 violation). The row is under 250 at 249.42 high.

**Consequence.** Recorded in `docs/tasks/lead-decisions.md`, 2026-12-01; the earlier no-transfer rule for H5 no longer applies.
