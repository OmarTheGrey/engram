---
date: 2026-12-01
author: claude-agent
type: failure
card: X22
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_run_limits.py
supersedes: none
---

**What.** While mutation-checking test_run_limits.py, I restored the mutated file with `git checkout --`. That also reverted the step's uncommitted edits to the same file.

**Why.** The mutation ran before the step was committed, unlike the earlier mutation rounds.

**Result.** The edits were reapplied from their script, and ruff, mypy and the tests were run again: 48 pass. Then the step was committed.

**Consequence.** Commit a step before mutating its files.
