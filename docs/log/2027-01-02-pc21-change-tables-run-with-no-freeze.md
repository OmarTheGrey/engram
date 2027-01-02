---
date: 2027-01-02
author: claude-orchestrator
type: change
card: PC21
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/scripts/h1_table.py
  - Makefile
  - scripts/check-log.ts
  - research/tests/test_freeze.py
supersedes: none
---

**What.** The thesis tables, their siblings and their fixtures run with no milestone and no flag. `--no-freeze` and `NO_FREEZE=1` are gone; a result with no freeze says so. The log checks read every milestone under `research/configs/freeze/`, not one by name.

**Why.** The lead dropped the interim freeze, and the tables refused to run without it.

**Result.** Such a result decides nothing and carries no verdict. A recorded milestone is held to as before. `make interim` never depended on one. No code a pilot config runs was edited, no MANIFEST row reads these files' output, and no milestone or tag was made.

**Consequence.** `make analysis-freeze NAME=prereg-v1` is due before that tag, by gate D.
