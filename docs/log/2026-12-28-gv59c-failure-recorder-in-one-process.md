---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/hook-guard.ts
  - packages/cli/test/hook-guard.test.ts
supersedes: none
---

**What.** The first form of the two-process block lost what the third process had given.

**Why.** The process that decides was ended with its record half made, and one that died after its block said the record was only late.

**Result.** It now runs in a group of its own, is never ended once it has said a block, and says beforehand what to answer if it dies. The watch then leaves the line for `engram doctor`.

**Consequence.** Tests play each case: stuck after the block, dead after it, and cut short while saying it.
