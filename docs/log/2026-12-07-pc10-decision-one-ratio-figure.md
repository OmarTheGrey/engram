---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/pilot_roster.py
  - research/configs/pilot-roster.json
  - research/tests/test_pilot_roster.py
supersedes: none
---

**What.** The roster now rounds each ratio up to six decimals, as `research/configs/spend-ratios.json` does, and a test holds every paid roster ratio equal to the spend ratios' figure.

**Why.** The review found GLM-5.3's roster ratios (0.633636, 0.233333, 0.63211) a millionth below the spend ratios' (0.633637, 0.233334, 0.632111): two figures for one quantity, the roster rounding to nearest.

**Result.** `ratio_up` in `research/scripts/pilot_roster.py` uses decimal ceiling arithmetic; only GLM-5.3's entry moves, every other paid ratio being exact. `research/tests/test_pilot_roster.py`: 41 passed.

**Consequence.** The cap still reads spend-ratios.json alone; the roster can no longer disagree with it.
