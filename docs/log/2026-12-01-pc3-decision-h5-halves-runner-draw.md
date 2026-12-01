---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: H5
evidence:
  - research/results/h1-pilot-design.json
  - research/scripts/pilot_design.py
  - packages/runner/src/replay-validate.ts
supersedes: none
---

**What.** H5's training halves and replay tasks are committed in the design: the airline train list split 15 and 15 at H5P's `split_seed` 20261125, and the replay's 5 tasks drawn from the validation half at 20261126, both by the runner's own seeded draw (`drawHeldOut`), ported to Python and checked against vectors from the TypeScript.

**Why.** Review finding PC3-S2: the config said "the first half", which is not H5P's rule, and no train id was committed. H5P names a seeded shuffle but no algorithm; the runner's draw is the one the replay already uses.

**Result.** Induction 0, 1, 3, 4, 5, 17, 20, 21, 23, 28, 36, 39, 40, 41, 46; replay 15, 27, 33, 43, 47.

**Consequence.** The harness card uses these.
