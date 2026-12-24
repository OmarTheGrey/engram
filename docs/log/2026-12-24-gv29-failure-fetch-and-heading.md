---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV29
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_prereg.py
supersedes: none
---

**What.** Two small failures. `git fetch origin` could not reach github.com (port 443 timed out), so the branch was cut from the local `origin/post-dogfood` at 89de15c2a, which already holds cards GV8 and PC20. Then the first run after writing the proposals failed one test: it required each heading to end "(not scheduled)", while the headings name their cards first, "(cards GV2 and X15; not scheduled)".

**Why.** No network on the machine at the time; the test was written before the heading form was chosen.

**Result.** The test now requires "; not scheduled)" at the end of a heading; all 34 tests pass. The merge step's rebase picks up anything merged since.

**Consequence.** None for the proposals.
