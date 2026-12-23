---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/core/src/receipt.ts
  - packages/core/test/db/schema-v2.test.ts
supersedes: none
---

**What.** The second review found that under `erasure.mode: shred` an item's label is not sealed, yet the offboarding report's `not_reached` and the signed receipt's `cannot_prove` listed only refs, hashes and earlier content as left in clear. A backup, free page or write-ahead log frame taken before the erasure still says a named person held a sensitive health memory, while both texts implied otherwise.

**Why.** The first fix pass erased the label from the live log and stopped there; the texts that state what a shred leaves were not reread for the new field.

**Result.** A test on both backends writes a labelled item under shred, sees the label in clear before the erasure and gone after, and requires both texts to name it; it failed, then passed once both strings named the label.

**Consequence.** Any new unsealed field must be named in both texts.
