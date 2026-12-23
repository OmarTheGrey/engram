---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/statement-cache.ts
  - packages/core/test/db/postgres.test.ts
supersedes: none
---

**What.** Three failures. PowerShell's `[IO.File]` with relative paths resolved against the process's folder, the main checkout, and wrote three item 1 edits there; restored with `git checkout`, the main checkout left clean. A patch saved with PowerShell's `>` was UTF-16 and did not apply; edits were redone with the Edit tool. A TypeScript parameter property in `statement-cache.ts` broke node's strip-only run of a subprocess (the append-writer test caught it).

**Why.** Shell defaults on this machine, and node runs these files by stripping types.

**Result.** All fixed; scripts now run from the worktree's `.engram/` folder.

**Consequence.** No parameter properties in core.
