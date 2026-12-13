---
date: 2026-12-13
author: claude-agent
type: change
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/pilot_design.py
  - research/results/h1-pilot-design.json
supersedes: none
---

**What.** The design gains `sensitivities.judge_reasoning_ignored`: every judge call priced as a model that cannot turn reasoning off.

**Why.** The review: H1 makes up to 33,816 judge calls, and no sensitivity covered the judge ignoring effort none.

**Result.** The total high would be 124.14 dollars against 70.20; the cumulative caps then stop the run that overruns, and H1 stopped at its cap would end incomplete. The pre-registration's Budget says so.

**Consequence.** The smoke run's ledger is read for the judge's reasoning tokens before H1's sessions.
