---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/governance.ts
  - packages/core/src/plane/governance.ts
  - packages/server/test/governance.test.ts
  - packages/core/test/unit/plane/governance.test.ts
supersedes: none
---

**What.** Two gaps in the membership watch, found by reading it before the gates. Two surfaces serving one log under different key files each compared the log's heads with their own file at every interval, so each would have recorded the other's actors as removed and its own as added, every minute, without end. And a first reread that configured no one wrote no head, so the first actor added later was taken as the baseline and never recorded.

**Why.** The heads belong to the log, the files to a process.

**Result.** A watch now records only when its files differ from what it last recorded, and a baseline of no one writes one head of no actor. A test for each, on both backends for the second.

**Consequence.** Each surface still records its own files' state when it starts.
