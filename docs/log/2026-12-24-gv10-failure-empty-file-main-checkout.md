---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read-reason.ts
supersedes: none
---

**What.** A PowerShell edit read and wrote a file through .NET's `ReadAllText` and `WriteAllText` with a relative path. .NET resolves relative paths against the process's directory, not the shell's location, so the read failed and the write created an empty `read-reason.ts` in the main checkout.

**Why.** PowerShell's `cd` does not move .NET's current directory.

**Result.** The empty file was removed at once; the main checkout's status was clean after. Later edits used absolute paths or a node script.

**Consequence.** Edits in a worktree pass absolute paths to .NET calls.
