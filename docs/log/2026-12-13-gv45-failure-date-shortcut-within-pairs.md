---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_bench.py
  - research/results/h1-team-memory-bench.json
supersedes: none
---

**What.** Within revoked and expired pairs the question's date predicted the outcome: the cuts were not spread across the year, so where a question fell in it carried the answer.

**Why.** The gate measured date features over all probes, where ordinary pairs diluted them, and never within the kinds whose outcome the date sets.

**Result.** Each pair's cut is now uniform across 2028, ten days from either end; the permitted probe is dated one to ten days before it, the withheld one on it or up to nine days after. A new gate fits day of year, month, half-year and year within each kind and its pairs, at most 0.60: revoked 0.489, 0.485, 0.500, 0.500; expired 0.492, 0.492, 0.523, 0.500.

**Consequence.** The check fails the build if a date feature within either kind exceeds 0.60.
