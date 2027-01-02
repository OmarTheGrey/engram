---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: PC21
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - packages/core/bench/guard.ts
  - research/configs/guard-workload.json
supersedes: none
---

**What.** Two edits to proposal P9: it says that an unofficial run of its table, and later ones, have been seen, and that the table measures the guard on the text index, its default since card GV67.

**Why.** The lead's words of 2027-01-02, "approve the prereg changes", to the question "Yes or no on three pre-registration changes: the line 274 wording, the line naming the speed results file, and the two P9 edits."

**Result.** The criterion, the sample, the workload file (sha256 still 19bd7aee) and its rule are unchanged. P10 to P12 are untouched, held by a new hash in the test.

**Consequence.** P9 stays a proposal, neither scheduled nor registered.
