---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV53
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - docs/tasks/GV53.md
supersedes: none
---

**What.** A PowerShell edit named its files by relative paths after a `cd` into the worktree. .NET's file calls resolve against the process's own folder, which was the main checkout, so the read failed and the write left empty `research/analysis/h2.py` and `research/tests/test_h2_coprimary.py` there, untracked. An empty `packages/core/test/property/timing-parity.test.ts`, written earlier the same morning, was found beside them.

**Why.** `cd` moves PowerShell's location, not the .NET current directory.

**Result.** All three empty files were removed at once; the main checkout is clean. The edit was redone with absolute paths.

**Consequence.** Every scripted file edit names absolute paths.
