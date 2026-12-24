---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
supersedes: none
---

**What.** `pnpm exec biome check` with a PowerShell array of paths processed no file.

**Why.** pnpm's PowerShell shim passed the array as one argument holding every path.

**Result.** Run from a bash script, biome checked the ten files.

**Consequence.** Pass several paths to pnpm through bash on this machine.
