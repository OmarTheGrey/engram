---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
supersedes: none
---

**What.** A script edit of `packages/cli/src/commands.ts` searched for an anchor that occurs twice, matched `reviewCommand`'s, and replaced 1,634 lines.

**Why.** The anchor, `if (sub === "answer")`, is card TW16's in `engram review` too; the script took the first match without checking it was the only one.

**Result.** `tsc` failed at once; the file was restored from the last commit and every edit applied again by a script that asserts each anchor occurs exactly once. The CLI project then passed, 1,661 tests.

**Consequence.** Every later edit asserted a single match.
