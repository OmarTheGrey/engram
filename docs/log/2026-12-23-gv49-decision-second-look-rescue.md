---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV49
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/second-look.test.ts
supersedes: none
---

**What.** Card GV3's residual is closed narrowly. When an item's content at a read's snapshot comes back from the log redacted, a store hit on it stands, in the store's order, if the store matched what the item holds under the lock (`Match.hits`, each in-scope hit's strict content hash). Every other item is judged as before.

**Why.** Before card GV3 the snapshot held its content in memory, so a record redacted and written again with the same content kept its hit. Once the log has lost that content, matching what is admitted now is the nearest sound rule.

**Result.** The new test fails without the rescue and passes with it. Access is never affected: the rescue only keeps or orders an item the reader already reaches.

**Consequence.** An item whose own content is the redaction marker, updated mid-search, falls under the same rule.
