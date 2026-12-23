---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV47
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/analysis/judge_check.py
  - research/tests/test_judge_check.py
supersedes: none
---

**What.** Each reply's weight was its stratum's population over every drawn row of the stratum, rows with a missing verdict included, though the agreement then dropped those rows. A stratum with k of n verdicts missing carried a share of population times (n minus k) over n. The fixture showed it: C3/utility weighed 2 a reply where 3 keeps its share. At registered size the bias would grow with the deciding judge's parse failures, which can differ by condition, the very error E7 exists to expose.

**Why.** The weights were computed before the pairs, not from them, and no test planted a missing verdict in a weighted stratum.

**Result.** The weights now come from the rows with both verdicts; a planted test keeps two equal strata at equal shares (0.5, not 0.4), and the fixture's end-to-end test checks every stratum's weight.

**Consequence.** Caught before the freeze; no deviation needed.
