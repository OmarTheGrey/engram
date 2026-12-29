---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/test/helpers/guard-before/read.ts
  - packages/core/test/property/guard-hits.test.ts
supersedes: none
---

**What.** A guard's `filtered` count moved with items withheld from its asker, before this card and in it.

**Why.** The fetch orders matches with the live ones first and stops at a limit. A withheld match past the last live one took a place there, so fewer of the asker's own expired items were fetched and counted.

**Result.** Found by the property that compares the guard with the one before, once withholds were judged in the database. No hidden item was returned or named, and the released items were always right. The fetch now goes on until the limit is filled by what the asker reaches. The frozen guard is mended in the same line, its only edit.

**Consequence.** This is the one answer the card changes: `filtered` is now the count without the hidden items.
