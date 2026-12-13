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
supersedes: docs/log/2026-12-13-pc13-decision-cluster-guard.md
---

**What.** A rate is unsupported below 30 effective clusters (Kish's), not 10; a supported rate with fewer than 5 clusters holding an event, or a non-event, takes the Wilson score interval at the observed rate on the effective number of clusters, labelled "few events: Wilson on effective clusters"; otherwise the cluster percentile bootstrap.

**Why.** The orchestrating session's decision on the review, under the lead's words "close all the open questions using your best judgement give nyour knowledge of the project": the bootstrap gave zero width at zero events and intervals narrower than Wilson near zero.

**Result.** It can never have zero width and is never narrower than Wilson on the items (`test_one_event_in_761_is_not_narrower_than_wilson_on_items`).

**Consequence.** Registered in the Interval amendment.
