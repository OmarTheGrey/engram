---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
supersedes: none
---

**What.** In the third fix pass, a PowerShell edit of `packages/core/src/crypto/sealed.ts` through `[IO.File]::ReadAllText` and `WriteAllText` with a relative path read and wrote the main checkout's copy, the same mistake as the second pass's failure entry.

**Why.** The edit ran after `cd` into the worktree, and .NET's current directory stayed the main checkout. The test run that followed showed no change in behaviour, which gave it away.

**Result.** `git status` in the main checkout showed only that file, and its diff only that edit; it was restored with `git checkout --` and the main checkout is clean. The edit was made again in the worktree with the editor, by absolute path.

**Consequence.** Scripted edits resolve every path from the worktree's absolute path first (`Join-Path` on `(Get-Location).Path`), as the rest of this pass did.
