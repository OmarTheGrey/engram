---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: H2
evidence:
  - research/analysis/partner.py
  - research/tests/test_analysis.py
supersedes: none
---

**What.** A partner result whose own freeze record listed files differing from the milestone with no deviation was accepted, as was one with no `differing` list.

**Why.** The second pass compared the partner's hold with this run's but never applied to the partner's record the rule this run keeps.

**Result.** The partner's record must list its differing files; any differing needs a deviation; a recorded deviation must be an entry in this repository, committed, unchanged since the partner read it, declaring and naming each of its differing files. Five tests, failing on the old code.

**Consequence.** Holm reads only a p-value whose own run kept the freeze.
