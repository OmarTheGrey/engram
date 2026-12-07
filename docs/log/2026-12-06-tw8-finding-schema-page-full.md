---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW8
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/sqlite-bytes.ts
  - packages/core/src/side-tables.ts
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** A migrated SQLite log's schema table now fills page 1 (26 entries, 2,822 bytes of SQL after migration 9). Any migration that adds a table pushes it to a second page, and after the receipt's reclaim (`secure_delete`, `VACUUM`, a truncating checkpoint) that page keeps stale bytes in its unallocated space, so `engram verify-receipt` answers `unchecked` on every log.

**Why.** SQLite does not zero a page's shrunk cell pointer array when a split moves cells, even under `secure_delete`; the bytes are schema text and old pointers, never a person's content.

**Result.** Not fixed here: card TW8 needed no table. Cards TW11, TW18, TW28, TW34 and TW45 plan side tables and will each meet it.

**Consequence.** For card TW29 and the erasure receipt's owner: either the byte check reads the schema b-tree's leaves apart, or the reclaim rebuilds them; a backlog row, not this card's change.
