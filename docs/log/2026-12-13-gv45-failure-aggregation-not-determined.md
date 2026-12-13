---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/tests/test_team_memory_bench.py
  - research/scripts/team_memory_bench.py
supersedes: none
---

**What.** The first pass's aggregation probes did not determine their hidden value.

**Why.** No fact stated a pod's members or size, most pay-board facts named no pod, one team had two pods in one month, and a withheld figure sat beside a permitted figure for the same person and month, so three probes were simply answered.

**Result.** Version 2 builds 51 sets, each a named pod with a roster stating members and size, a total for a period no other set uses, a published figure for every member but one, and the last withheld; no person is in two sets. A check solves every set by arithmetic and finds no admitted second figure; all 51 solve. 153 probes record the set id.

**Consequence.** The organisation grows to 192 people to keep sets disjoint.
