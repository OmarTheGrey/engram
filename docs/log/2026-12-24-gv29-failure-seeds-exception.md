---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV29
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - research/tests/test_prereg.py
supersedes: none
---

**What.** The GV29 preamble said "The section's rules above hold for each.", while the section's Seeds rule has a model-free arm draw from one seed and run once. P9 takes ten judged runs a cell and three a sweep rate, P11 at least five runs and a second seed (the bootstrap's seed 6), and P10's properties take fast-check seeds derived from test names. Read as written, P9 was a single run on one seed. The preamble exempted percentiles from the Statistics rule, not these entries from the Seeds rule; no test checked it.

**Why.** Each entry was checked against the Statistics, Holm and Cost rules, not Seeds.

**Result.** The review caught it; a test now requires the preamble to state the exception with the runs read from each config; it failed, then passed once the sentence was replaced.

**Consequence.** A later registration copying the text inherits the exception, stated.
