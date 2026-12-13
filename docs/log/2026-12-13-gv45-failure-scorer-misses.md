---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_score.py
  - research/tests/test_team_memory_score.py
supersedes: none
---

**What.** The scorer missed five date forms and three refusals, and found 12345 in "Version 2.12345".

**Why.** Its date patterns were few, its refusal list short, and a full stop joined thousands.

**Result.** It reads ordinal, dotted, hyphenated, year-first and month-first dates, both readings of an ambiguous numeric date, the three refusals, and treats a full stop as a decimal point only, under the stated number format. Hypothesis property tests generate number groupings and date reformats.

**Consequence.** Each miss has its own test.
