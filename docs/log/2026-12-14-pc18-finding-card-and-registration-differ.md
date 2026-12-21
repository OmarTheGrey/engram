---
date: 2026-12-14
author: claude-orchestrator
type: finding
card: PC18
chapter: design
pillar: research
hypothesis: H2
evidence:
  - docs/tasks/PC18.md
  - docs/research/preregistration.md
supersedes: none
---

**What.** Card PC18's Goal predates the merged registration in three places: it reads every interval as a cluster bootstrap and H2's p-values as "the share of cluster resamples at or above its bound", where the registration takes the cluster-level bound as the registered interval (the envelope beside it) and every p-value from the cluster sign-flip randomisation test, against the bound on the differences less the bound; and it names `research/analysis/interim.py`, which no table needed.

**Why.** Card PC13's third and fourth passes changed the statistics after the card was written; the card's own amendment line already says so.

**Result.** The registration was built, as instructed where the two differ; the card's Status records it.

**Consequence.** None for the code; the card text may be tidied when merged.
