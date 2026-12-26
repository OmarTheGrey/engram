---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
supersedes: none
---

**What.** Resuming the interrupted attempt, a PowerShell rewrite of `postgres.ts` to turn its 96 carriage-return line ends into plain ones used .NET's `ReadAllText` and `WriteAllText` with a relative path, which .NET resolves against the process's start folder, the main checkout, not the worktree.

**Why.** PowerShell's `cd` moves its own location, not the process's current directory.

**Result.** The main checkout's copy was read and written back with the same bytes (no carriage returns in it): `git status` there stayed clean. The worktree's file was then fixed by its absolute path. Every later rewrite used absolute paths.

**Consequence.** Builders on this machine pass absolute paths to .NET file calls from PowerShell.
