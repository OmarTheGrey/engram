---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC15
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_interim_tier.py
  - AGENTS.md
supersedes: none
---

**What.** Twice in the rebase onto PC14 (#346), one PowerShell line ran a conflict resolver, `git add` and `git rebase --continue` together. The resolver failed (once on an assertion about AGENTS.md's last line, once on quoting), but the line went on, so files still holding conflict markers were staged and committed into the rebased commit.

**Why.** PowerShell's `;` runs the next command whatever the last one's exit code, and `git add` accepts a file with markers.

**Result.** Both times the rebase was aborted, returning the branch to its state before it, and done again one step at a time: each resolver a file of its own, its exit code and a search for markers read before `git add`, and `git rebase --continue` only after. The final branch holds no marker (checked over every file it changes).

**Consequence.** A conflict step is never chained with the commands that commit it.
