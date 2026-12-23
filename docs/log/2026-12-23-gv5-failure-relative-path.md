---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/index.ts
supersedes: none
---

**What.** A PowerShell edit by .NET's file methods, given paths relative to the worktree, read and wrote the main checkout's files instead: the main checkout's `packages/core/src/index.ts` gained the card's export lines, and a failed read left an empty `text-index.ts` there.

**Why.** .NET resolves a relative path against the process's own folder, which the shell's location does not move.

**Result.** Both were found at once by `git status` in the main checkout, which was restored to clean (the file reverted, the empty file removed); the edits were made again in the worktree by absolute paths. Every later scripted edit names an absolute path.

**Consequence.** The worktree's resume notes carry the warning for any later builder.
