---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/kit/test/kit.test.ts
  - packages/kit/test/conformance/suite.ts
supersedes: none
---

**What.** Biome refused the formatting of three test files of the failing-tests commit; on Windows, PowerShell passed the list of changed files to biome as one path, which biome ignored.

**Why.** The tests were written before a format run, and PowerShell's pnpm shim joins an array argument.

**Result.** Formatted through a bash script in the worktree's .engram folder; biome passes (one information note in harness.ts, from before the card).

**Consequence.** File lists go to biome from bash.
