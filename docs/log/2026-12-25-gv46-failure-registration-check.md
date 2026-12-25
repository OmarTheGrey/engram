---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV46
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/tests/test_prereg.py
  - research/configs/rls-baseline.json
supersedes: none
---

**What.** Two edits to the pre-registration test let through what it used to stop. The independent review found it (B2).

**Why.** A `gv-` name alone excused a row from serving a hypothesis, so `gv-h1-table-second.json` made from `h1-table.json` passed. `harnessed` took any result of a card named anywhere in a Harness field.

**Result.** Card PC17's `is_registered_table` (its text at 44840e63d) replaces `harnessed`: one experiment must name the config's table and card. A `gv-` row is excused only by that rule or by its path in the registration or a proposal. The review's bad inputs are tests that must be refused.

**Consequence.** PC17's branch has since moved to a looser helper with an optional table; the merge should keep the strict one.
