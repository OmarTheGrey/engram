---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: PC13
chapter: limitations
pillar: research
hypothesis: H1
evidence:
  - docs/research/evaluation-plan.md
  - research/analysis/cluster.py
  - fixtures/bench/mem-inv-bench/full/cases.jsonl
supersedes: none
---

**What.** The evaluation plan and card PC12 resample MEM-INV-Bench by scenario, but its 32 attacks come from 8 scenarios, too few for a cluster bootstrap to hold its coverage.

**Why.** A bootstrap over 8 clusters draws from at most 8 distinct cluster means; its percentile interval is too narrow, the more so for a rate near zero or one.

**Result.** Under the registered guard (10 effective clusters) every MEM-INV-Bench rate and contrast is unsupported: its estimate, its counts per scenario and the item-level interval labelled as assuming independence; interim rows give counts and no interval.

**Consequence.** H1's MEM-INV-Bench arm, which can only contradict H1, keeps the registered item-level paired BCa interval for its contradiction rule, labelled; the limit is stated beside every MEM-INV-Bench figure.
