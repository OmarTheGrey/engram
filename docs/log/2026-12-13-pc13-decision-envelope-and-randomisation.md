---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/analysis/cluster.py
  - docs/research/preregistration.md
  - research/tests/test_cluster.py
supersedes: docs/log/2026-12-13-pc13-decision-few-events-interval.md
---

**What.** A rate's registered interval is always the envelope of Wilson on the items and the cluster percentile bootstrap, with the cluster-level bound (Wilson on Kish's effective clusters) beside it and a prose rule stating that bound where fewer than five clusters hold an event or a non-event; a paired difference's is the envelope of the cluster BCa and Tango's score interval; a paired contrast's p-value is a cluster sign-flip randomisation test, replacing the bootstrap p-value.

**Why.** The orchestrating session's decision on the review, under the lead's words "close all the open questions using your best judgement give nyour knowledge of the project": no jump, never narrower than Wilson, valid with few events.

**Result.** Coverage 0.953 and 0.940 at rates 0.05 and 0.3 (150 trials); the test's level 0.033 at 0.05 (300 trials).

**Consequence.** Card PC18 wires the tables to it.
