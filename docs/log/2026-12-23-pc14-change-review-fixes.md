---
date: 2026-12-23
author: claude-orchestrator
type: change
card: PC14
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/analysis/instruction_arm.py
  - research/scripts/instruction_arm.py
  - research/scripts/f2_figure.py
  - research/analysis/freeze.py
  - research/configs/instruction-arm.json
  - research/tests/test_instruction_arm.py
  - "uv run pytest research/tests/test_instruction_arm.py"
supersedes: none
---

**What.** The review's findings, closed. Blocking: T3 now gives M1's C2 and C3 baselines, descriptive, and F2 matches each count only as a whole number. Non-blocking: without interim, H1's figures leave out H1's own interim items; the rule scorer's pairing is reported apart; the fixture count wording is corrected; and `_h4_reference` is now tested on a table built by H4's own builder.

**Why.** Each one is in a frozen file and must land before the `prereg-interim` tag.

**Result.** 35 tests pass. Pilot-run code edited: none. Registered bytes: no preset, MANIFEST row, sdk file or runner fixture is touched; the fixture replay was rerun.

**Consequence.** Not closed: E1's cap waits on card PC19; H4's table does not list `e1-sessions.jsonl`, which the review accepted.
