---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: PC17
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/tasks/PC17.md
  - research/scripts/ablations.py
supersedes: none
---

**What.** Card PC17 and the registration differ on the latency figures. The card asks for a percentile bootstrap over five runs; E9 registers the median of the five runs' figures and their range, with no bootstrap over five runs.

**Why.** The card was written with the evaluation plan's first wording; card PC13's fix passes changed the registration afterwards.

**Result.** The registration wins: `ablations.py` gives the median and the range, and a test holds that no interval is written for a latency. The rest agrees: the six mechanisms, the two data sets, the percentiles, the sample floor and the slots.

**Consequence.** The card's text is left as history; its status line names the difference.
