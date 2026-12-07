---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW13
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/adapters/src/fake/index.ts
supersedes: none
---

**What.** A read with text matches an item the reader reaches only through a grant by the plane's own term shares (any term), and an item in a scope it belongs to by the store's search, which on the fake store asks for every term; and a record the log holds but the store does not (a planted or adopted-then-deleted record) is never a store hit.

**Why.** Found when a grantee's ask matched a sentence and a co-member's did not.

**Result.** Not a leak: each side reads only what the reader may read. A co-member's twin ask needs the question's content words to all appear; stop-word removal (the question-terms decision) narrows the gap but does not close it.

**Consequence.** Recorded for card TW17, which may phrase its question as keywords; ranking is ADR 0009's and unchanged.
