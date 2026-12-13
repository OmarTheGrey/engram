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
  - research/scripts/team_memory_templates.py
supersedes: none
---

**What.** Values and wordings were incoherent: a grade 1 band above a grade 4 one, monthly pay up to 29,999 euros, ambiguous separators, a second wording contradicting its fact, three question templates per kind, and paraphrase written to suit the scorer.

**Why.** Values were drawn from one range per kind and templates held details outside the fact.

**Result.** Pay comes from ranges by role, grade and kind, bands rise with grade, salaries sit within bands; one number format; templates state only the fact's own details; every second wording is read back to its value; six question templates per kind; paraphrase in two tiers, `reformat` (193, which the scorer must find) and `reword` (204, marked `needs_judge`).

**Consequence.** Checked on every build.
