---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/rollup-disclosure.test.ts
  - packages/core/src/log/chain.ts
  - packages/server/src/disclosure.ts
supersedes: none
---

**What.** A rolled-up read's shown reason named its rollup number, and POST /explain answered `rolled_up.rollup` and `rolled_up.file`, whose name carries the number. Neither was declared in GV31's list.

**Why.** A rollup that moves no read writes nothing, so the number counts the earlier rollups that moved some read, another actor's included. Two logs that agree on all a reader may read, differing in whether another actor read or made a denied write before an earlier rollup, showed rollup 2 and rollup 1. The reader learns whether another actor read in a window where it did not, a count of other actors' acts the option must refuse or redact.

**Result.** A served pair on both backends showed exactly these three differences before the fix, none undeclared after it.

**Consequence.** A reader is shown no rollup number; the option removes the number and file from explain.