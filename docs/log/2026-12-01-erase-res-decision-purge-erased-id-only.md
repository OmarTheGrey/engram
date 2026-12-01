---
date: 2026-12-01
author: claude-agent
type: decision
card: ERASE-RES
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - docs/decisions/0010-retention-retires.md
supersedes: none
---

**What.** Adoption deletes a record holding erased content only under the erased id itself; under another id (a moved folder's re-keyed file, a copy) it is refused and kept, as before.

**Why.** The task names records under an erased or swept id. Under its own id the record is the bytes the erasure owed; under a new id the plane cannot tell the erased record from a copy someone made, and an offboarded scope's later writes are item 38 (a), not built under redaction.

**Result.** Pinned by the 'kept' test of `erasure-gaps.test.ts`. Under the twin dogfood a moved folder's Claude Code files are re-keyed and refuse deletion anyway (`ReadOnlyItemError`).

**Consequence.** If wrong, such copies stay refused in the store, never served; widening it is one condition in `erasedRefusal`.
