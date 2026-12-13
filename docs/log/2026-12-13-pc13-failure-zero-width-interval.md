---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC13
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/cluster.py
  - research/tests/test_cluster.py
supersedes: none
---

**What.** The cluster bootstrap gave a zero-width interval when every outcome was zero, and a test asserted it.

**Why.** A bootstrap over clusters with no event, or one, has a point or near-point distribution: one leak in 761 items gave [0, 0.0040] where Wilson on the items gives [0.0002, 0.0074].

**Result.** The enforced condition's rates, near zero, would have carried intervals narrower than the registered Wilson intervals they replace.

**Consequence.** The few-events rule (fewer than 5 clusters holding an event or a non-event: Wilson on the effective number of clusters) and the guard at 30 effective clusters, each tested; the test that asserted zero width is rewritten.
