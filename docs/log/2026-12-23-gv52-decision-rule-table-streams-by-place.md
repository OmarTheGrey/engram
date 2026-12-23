---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV52
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/analysis/judge_check.py
  - research/tests/test_judge_check.py
  - research/configs/judge-check-fixture.json
supersedes: none
---

**What.** E7's rule scorer table (`rule_table`) draws each condition's resampling streams from the condition's registered place (`_place`: C2 0, C3 1, C4 2, C5 3), as the agreement table already did, not from its rank among the conditions present.

**Why.** A subset missing a condition, such as the set without the interim items, shifted every later condition's streams and so moved their intervals with no change in their data. The fix moves no registered result: E7 has no MANIFEST row, and with all four conditions present the rank equals the place, so the streams are the same numbers.

**Result.** A new test drops C2 and finds C3, C4 and C5 unchanged; a probe on the replayed judge-check fixture's census finds its four conditions' ranks equal to their places.

**Consequence.** Nothing for the registered run; the interim and the without-interim figures stay comparable.
