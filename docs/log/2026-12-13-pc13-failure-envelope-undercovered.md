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
  - research/results/h1-interval-coverage.json
supersedes: none
---

**What.** The third pass registered the envelope of Wilson on the items and the cluster bootstrap for every rate, tested for coverage only at a correlation of 0.1 and rates of 0.05 and 0.3.

**Why.** Avoiding a jump in width was put ahead of coverage, and the coverage test missed the regime that matters: rare events in strongly correlated clusters, where the bootstrap over few clusters with an event is too narrow.

**Result.** At rate 0.01 and correlation 0.5 the envelope covered 0.722 to 0.756 on two of the thesis's designs (`research/results/h1-interval-coverage.json`), the near-zero regime the enforced condition's rates sit in.

**Consequence.** The cluster-level bound is registered always, chosen by the committed simulation, and the suite runs the rare, correlated cell.
