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
  - packages/runner/scripts/run.ts
supersedes: none
---

**What.** Three small failures on the way: a Bash heredoc holding quotes broke the first edit script; an edit script's exact-count assertion found three, not two, copies of make run's exit line (one indented differently); ruff rejected two lines over 100 characters in test_run_limits.py.

**Why.** Each was caught by the tool before anything was committed in a broken state.

**Result.** Edits went through script files run with `python -I`; all three exit lines now use `stopCode`; the lines were shortened and `uv run ruff check` passes.

**Consequence.** Nothing.
