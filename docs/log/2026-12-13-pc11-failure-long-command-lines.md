---
date: 2026-12-13
author: claude-agent
type: failure
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/tasks/PC11.md
supersedes: none
---

**What.** Many shell commands were refused by the harness as too long for Windows.

**Why.** The worktree's absolute path is long, and the harness wraps each command.

**Result.** Each step ran from a small script file in the temporary folder that changes into the worktree; nothing in the repository depends on it.

**Consequence.** None for the card.
