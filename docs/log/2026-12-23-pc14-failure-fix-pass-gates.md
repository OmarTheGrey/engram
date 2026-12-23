---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC14
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/log/2026-12-23-pc14-change-instruction-arm-harness.md
  - research/configs/instruction-arm.json
  - research/scripts/instruction_arm.py
supersedes: none
---

**What.** Three gates failed in the fix pass. The full research suite failed one test, `test_the_repository_log_consolidates`, and `make lint-docs` refused the same file: the corrected fixture count had taken the harness change entry to 156 words, over the limit of 150. `make lint` failed twice, first on biome's format of the new `h1_interim_items_from` list, then on docstring lines over 100 characters after an edit joined two lines.

**Why.** Each edit was made without checking the limit it could break.

**Result.** The entry was shortened, the list put on one line and the docstring rewrapped. `make lint`, `make lint-docs` and the three affected test files then gave 0.

**Consequence.** None.
