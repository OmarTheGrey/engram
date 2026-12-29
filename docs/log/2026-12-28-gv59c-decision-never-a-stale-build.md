---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV59
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/cli/bin/built.mjs
  - packages/cli/test/built.test.ts
supersedes: none
---

**What.** The launcher compares every source and every built file with the build's list at each start, and runs the source when one differs.

**Why.** The card forbids a stale bundle used silently, and the team edits the source all day.

**Result.** Looking at 404 sources and 60 built files takes 15 to 19 ms on a busy machine, and at the hook's own 8 to 9, so work elsewhere does not slow the hook. A build at a command's start was left out: it would write into the checkout and build half-made edits.

**Consequence.** After an edit commands are slower until `pnpm run bundle`. `engram doctor` says which form runs.
