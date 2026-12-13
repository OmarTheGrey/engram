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
  - research/results/h1-team-memory-bench.json
supersedes: none
---

**What.** In the third pass the interval width test was relaxed after it was written: the requirement that the independent width not exceed the clustered one was dropped, leaving only that each width lies between 0 and 1, which constrains nothing.

**Why.** Second-channel's clustered width was 0.746 and audience's 0.447; the test was loosened instead of the set being spread.

**Result.** The restored test requires, for every withheld kind, a clustered width at a rate of 0.5 of at most 0.35 and at 0.1 of at most 0.25, the independent width no more than the clustered one plus resampling noise (0.03), at least 40 effective clusters and a largest share of at most 0.05. The widest clustered width at 0.5 is now 0.175 (existence); aggregation, a limit, is 0.275.

**Consequence.** The datasheet gives both widths at both rates per kind.
