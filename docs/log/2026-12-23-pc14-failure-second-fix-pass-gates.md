---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC14
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - docs/log/2026-12-23-pc14-decision-f2-sizes-from-the-listing.md
  - research/tests/test_instruction_arm.py
  - "make lint"
  - "make lint-docs"
supersedes: none
---

**What.** The second fix pass's first gate run failed three ways. `uv run pytest research/tests` gave 1 failed (test_consolidate), 1,969 passed and 1 skipped; `make lint-docs` gave 2; both because the narrowed F2 sizes decision had 173 words. `make lint` gave 2 for three test lines of 101 characters.

**Why.** The decision gained the role checks without losing words, and the new refusal cases were written past the line limit.

**Result.** The decision was rewritten at under 150 words and the three lines shortened. Then `make lint` 0, `make lint-docs` 0, and test_instruction_arm, test_consolidate, test_freeze, test_run_limits and test_interim_tier 0 (280 passed).

**Consequence.** None beyond the rerun.