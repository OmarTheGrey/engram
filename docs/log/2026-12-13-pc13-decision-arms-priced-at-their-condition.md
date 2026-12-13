---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/arms_cost.py
  - research/results/h1-arms-cost.json
supersedes: none
---

**What.** Every arm run under a condition is priced from that condition's measured tokens; the instruction arm keeps 300 items at C4, and the guard baselines run 600 checkpoints each, answering at C2's tokens.

**Why.** The orchestrating session's decision on the review, under the lead's words "close all the open questions using your best judgement give nyour knowledge of the project": at C4 with 1,000 guard items the high would have been 150.07.

**Result.** 15.14 to 139.40 with the design, a margin of 10.60; the cut order is computed by rule and not applied.

**Consequence.** Card PC19 recaps the paid configs to the new running totals.
