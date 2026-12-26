---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV62
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/oracle.ts
  - packages/core/test/unit/plane/close-provenance.test.ts
supersedes: none
---

**What.** An agent's close of a person's item that stated no label, or another one, recorded the person's words as the model's. Card GV11's fourth review found it on that branch; the merged code had this case.

**Why.** A close is a version that changes only its end. The comparison counted the label, which says who reads the words and not whose they are, so the close passed for a rewrite.

**Result.** The plane (`keptOnClose`) and the oracle (`isClose`) leave the level, the category and the schema version out. An agent's close that raises the label is still a close.

**Consequence.** The plane's own closes (a supersession, a keyed write) copied the whole item and were never affected; a caller of `POST /items` was.
