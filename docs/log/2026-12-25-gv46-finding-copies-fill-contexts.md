---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV46
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - research/results/gv-rls-baseline.json
supersedes: none
---

**What.** On this benchmark most forbidden items in any path's context were not asked about: they share a word with the question, and most of the guard's are copies.

**Why.** The registered share counts the fact a probe names. `any_forbidden`, which goes beyond E4's stated outcome, counts every item returned.

**Result.** Contexts with at least one forbidden item, over all probes: guard 0.508, prefilter 0.761, rls_full (exploratory) 0.465, rls_scope 0.815. The guard's forbidden items by cause: audience 3,291, copy 5,823, owner 1,239.

**Consequence.** A copy under a lower label is the largest hole left for any filter on whole items. Nothing here shows what a later card would change.
