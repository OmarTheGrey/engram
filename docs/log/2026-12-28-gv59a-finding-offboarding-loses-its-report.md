---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** `engram erase` fails after it has erased, when the person has been asked a question and owns a memory file Engram did not write.

**Why.** Running every command's example over one world met the two together.

**Result.** The question is kept in the log alone, so it has no store record. The report then reads that record's store (`offboard.ts` line 606, called at lines 758 and 759) and throws "Cannot read properties of null". The person's items are gone by then, but the log has no report event and no receipt is written. Run again, it answers that nothing was left in the store, while the person's own file is still there. The same happens for a record the store no longer has.

**Consequence.** Not fixed here: part a changes no product code. It is a backlog row and needs a card soon.
