---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/text-index.test.ts
  - packages/cli/src/audit.ts
supersedes: none
---

**What.** Two shell slips while building. First, a PowerShell `[IO.File]::ReadAllText` with a relative path resolved against the main checkout, not the worktree; the read failed and the write after it created an empty untracked packages/cli/test/text-index.test.ts there (main predates that file, so nothing tracked was overwritten). It was removed at once and `git status` in the main checkout was clean again. Second, an edit script built its replacement pairs as `@('a' + "`n" + 'b', ...)`: the comma binds tighter than `+`, so the pairs were split wrongly and two lines of audit.ts changed; the file was restored with git and edited with the editor instead.

**Why.** .NET resolves paths against the process's start folder; PowerShell's operator precedence.

**Result.** No file outside the worktree remains; audit.ts carries only the intended change.

**Consequence.** Absolute paths only, every time.
