---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** In the second fix pass, a PowerShell edit of `offboard.ts` and `receipt.ts` through `[IO.File]::WriteAllText` with relative paths wrote to the main checkout, not the worktree: .NET resolves relative paths against the process's own directory, which `cd` does not move.

**Why.** PowerShell's location and .NET's current directory differ; the edit's success was read from the absence of an error, not from `git status`.

**Result.** `git status` in the worktree showed no change; the two files in the main checkout were restored with `git checkout --` (only that edit had touched them) and the main checkout is clean. The edits were made again in the worktree with the editor.

**Consequence.** Edits are made by absolute path, and each one is checked in `git status` of the tree meant.
