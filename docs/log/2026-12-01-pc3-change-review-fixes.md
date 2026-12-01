---
date: 2026-12-01
author: claude-agent
type: change
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/pilot_design.py
  - research/configs/pilot-design.json
  - research/tests/test_pilot_design.py
  - research/tests/test_run_limits.py
  - research/results/h1-pilot-design.json
supersedes: none
---

**What.** The review's fixes: cumulative caps, H4 without an M1 run, H5's halves and replay draw, preconditions and sensitivities in the row, and tests of the generator that need no pinned data.

**Why.** An independent review found 2 blockers, 5 should-fix findings and 7 notes; the orchestrator decided the fixes under the delegation.

**Result.** The committed configs equal what the generator writes from the committed row, without data; setting the judge's temperature to 0 or dropping the cap fails that test (mutation checked). New tests cover the ported draw, H5's phases, the judge attempts, `restrict` and the caps. 329 tests pass in the two files.

**Consequence.** The row and its register entries are regenerated.
