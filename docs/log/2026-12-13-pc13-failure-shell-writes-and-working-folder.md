---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC13
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_holm.py
supersedes: none
---

**What.** Three tool slips on Windows, each caught and undone before a commit.

**Why.** PowerShell's working folder returns to the main checkout between calls, so the first file-size survey read the main branch's files and reported card files missing; Windows PowerShell's `Set-Content -Encoding utf8` wrote a byte-order mark into `research/tests/test_holm.py`; and the Bash tool refused a `git worktree add` as too long a command line.

**Result.** Every later command sets the worktree folder first; the mark was stripped and line endings normalised, and files are written by the editor or by .NET with UTF-8 without a mark; the worktree was made from PowerShell.

**Consequence.** Nothing committed was affected; the same warning stands in card PC12's failure on shell writes.
