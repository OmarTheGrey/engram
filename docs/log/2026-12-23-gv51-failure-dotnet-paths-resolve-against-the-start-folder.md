---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV51
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/judge-check.test.ts
supersedes: none
---

**What.** An edit made through PowerShell's `[IO.File]::ReadAllText` and `WriteAllText` with a relative path, after `cd` into the GV51 worktree, wrote an empty file into the main checkout.

**Why.** .NET resolves a relative path against the process's own folder, which the agent shell keeps at the main checkout, not against PowerShell's location. The read failed there, as the main checkout held no such test file, and `WriteAllText` given the resulting null wrote a zero-byte `packages/runner/test/judge-check.test.ts`.

**Result.** Found by `git status` in the main checkout before the end of the card; the zero-byte untracked file was removed and the status is clean again. The edit was redone with absolute paths through the file tools.

**Consequence.** On this machine an agent gives .NET file calls absolute paths, or uses the file tools, and checks the main checkout's status before reporting.
