---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.9c
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/operator-key.test.ts
  - "ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/cli"
supersedes: none
---

**What.** The whole cli project: 1290 passed, 1 skipped, 1 failed, `names the key's id and the log's keys under it` timing out at 30 s.

**Why.** Load on the shared machine; the test derives keys and does not touch grants or this card's files.

**Result.** Rerun alone: 13 of 13 passed.

**Consequence.** None, a timeout under load.
