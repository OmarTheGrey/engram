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

**What.** The second pass's few-events rule switched at five event clusters, and paired differences were not covered.

**Why.** A switch between two methods with different widths jumps: on 761 items over 91 clusters the width was 0.0497 with events in four clusters and 0.0116 in five, below Wilson on the items; an all-zero difference still gave [0, 0], and two events in two clusters a BCa interval of [0, 0.0092].

**Result.** The registered interval would have narrowed as evidence of leaks grew.

**Consequence.** The envelope of Wilson on the items and the cluster bootstrap, the cluster-level bound beside it, Tango's interval in the paired envelope and a sign-flip randomisation test, with a monotonicity test and a coverage simulation.
