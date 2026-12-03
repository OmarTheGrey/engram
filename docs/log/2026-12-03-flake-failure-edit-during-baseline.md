---
date: 2026-12-03
author: claude-agent
type: failure
card: FLAKE
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/replay/rebuild.test.ts
supersedes: none
---

**What.** While the first loaded baseline (two core project runs of main beside the adapters project) was starting, the fixed rebuild test and helper were written into the same worktree.

**Why.** The baseline and the edit shared one checkout; vitest reads test files when it starts each file, so the first baseline run may have collected the edited file.

**Result.** The files were restored from git within a minute. Both baseline runs timed out the rebuild property at 30 s (reported 46.3 s and 46.2 s), which the fixed file cannot do, so both ran main's test; the second started after the restore in any case.

**Consequence.** Later measurements ran with no edit to the worktree while they ran.
