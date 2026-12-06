---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW12
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - AGENTS.md
  - CLAUDE.md
supersedes: none
---

**What.** The AGENTS.md command line for `engram grants --facet` was first written into the orchestrating session's own worktree (`.claude/worktrees/twin-status`), not this card's.

**Why.** One shell line ran `cd <this worktree> && (tests) &` and then the edit: the `&` sent the `cd` with the tests to a subshell, so the edit ran in the shell's starting folder, the other worktree.

**Result.** Found when `git status` showed no change here. That worktree's diff held only the one added line in each file, and both were restored there (`git checkout` of the two files, nothing else touched); the line was then written here, and CLAUDE.md copied from it.

**Consequence.** An edit by script names absolute paths, and a background job runs alone on its line.
