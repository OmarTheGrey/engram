---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/log/snapshot.test.ts
supersedes: none
---

**What.** A PowerShell edit used a relative path in a .NET call, which resolves against the process's folder, the main checkout: the read failed and the write after it left an empty `packages/core/test/unit/log/snapshot.test.ts` there.

**Why.** `[IO.File]` ignores the shell's current folder.

**Result.** Found by `git status` of the main checkout, its size 0 confirmed, and removed; the main checkout is clean. Every later edit used absolute paths.

**Consequence.** None in the branch.
