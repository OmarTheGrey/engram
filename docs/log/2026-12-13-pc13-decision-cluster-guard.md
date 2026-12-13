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
  - research/tests/test_cluster.py
supersedes: none
---

**What.** A rate or difference resting on fewer than 10 effective clusters (Kish's) in any unit is reported as unsupported, with its estimate and the item-level Wilson interval labelled as assuming independence; two crossed units take the widest of the pigeonhole and the two one-way intervals.

**Why.** A bootstrap over a handful of clusters undercovers. The team-memory datasheet allows the crossed interval or the wider one-way interval; the envelope of the three is the cautious reading of both.

**Result.** On planted clustered nulls the cluster interval covers at least 85 percent of 150 trials where Wilson covers markedly less (`test_the_cluster_interval_holds_its_coverage_where_wilson_does_not`).

**Consequence.** MEM-INV-Bench's 8 scenarios never carry a cluster interval; H1's contradiction rule keeps its item-level interval, labelled.
