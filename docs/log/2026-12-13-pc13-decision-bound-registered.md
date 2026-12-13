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
  - research/results/h1-interval-coverage.json
  - docs/research/preregistration.md
supersedes: docs/log/2026-12-13-pc13-decision-envelope-and-randomisation.md
---

**What.** The registered interval of every rate is the cluster-level bound (Wilson at the observed rate on Kish's effective number of clusters), and of every paired difference its cluster-level bound (Tango's score interval on the effective clusters), the envelope printed beside each; paired p-values stay the cluster sign-flip randomisation test, its smallest p of 2 to the minus m stated.

**Why.** The orchestrating session's decision on the review, under the lead's words "close all the open questions using your best judgement give nyour knowledge of the project": coverage must hold. The rule was to be the bound below a threshold T chosen by simulation; no T held 0.94 everywhere, so by the rule the bound is registered always.

**Result.** The bound covers at least 0.954 on every cell; no step in width.

**Consequence.** Card PC18 wires the tables to it.
