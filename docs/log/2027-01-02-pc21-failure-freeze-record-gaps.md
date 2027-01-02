---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: PC21
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
  - research/scripts/f2_figure.py
  - research/scripts/h3_lint_delta.py
supersedes: none
---

**What.** The review found the freeze record wrong in four more ways.

**Why.** A milestone named `prereg-v2` was written and then ignored. A deleted analysis file moved the sha256 and neither the commit nor the uncommitted list. A shallow clone read a deleted milestone as none taken. F2 and H4's reference p could come from another analysis.

**Result.** The highest `prereg-vN` governs; no other name is written or left in the folder. The package is asked of git as a folder. Where the history cannot be read the result says that it cannot know. Both readings take the partner's check. H3's lint table carries the record too, and the register refuses an interim row without one.

**Consequence.** Each has a test that fails on the code before.
