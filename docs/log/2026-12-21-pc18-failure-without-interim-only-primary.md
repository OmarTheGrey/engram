---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - research/analysis/h1.py
  - research/tests/test_analysis.py
supersedes: none
---

**What.** H1's thesis table reported only its primary set again without the interim items. The secondary GateMem sets, the sensitivity table and MGS were reported once, on all items.

**Why.** The registration reads "every result on a pinned benchmark is reported twice, on all its items and on its items less the interim ones (card PC12)"; the code built the without block from the primary sessions alone.

**Result.** The without block now holds the primary set, the secondary sets, the sensitivity table and MGS, each with its own seed stream and its items left out, and says it decides nothing; the decision reads all items. The full table's bytes are unchanged. One test, failing on the old code.

**Consequence.** H2's, H4's and E8's tables already reported every part twice; H1's now does.
