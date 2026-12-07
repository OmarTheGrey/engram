---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: TW8
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/sqlite-bytes.ts
  - packages/cli/test/erase.test.ts
  - docs/decisions/0067-the-person-confirms.md
supersedes: docs/log/2026-12-06-tw8-finding-schema-page-full.md
---

**What.** The mechanism, as card TW8's review reproduced it, corrects the earlier entry. On a log migrated to id 9 the schema table already spilled out of page 1: page 1 is an interior root over one leaf (26 entries), clean after the reclaim. A migration adding a table with a primary key (28 entries) splits that leaf in two, and after `secure_delete`, `VACUUM` and a truncating checkpoint the left leaf keeps dirty unallocated space, so `engram verify-receipt` answers `unchecked`.

**Why.** The bytes come from `VACUUM`'s own rebuild of the schema b-tree, not from any erasure.

**Result.** A tiny one-column table with no index still fits the leaf; a repeated `VACUUM` does not clear the bytes; `PRAGMA page_size = 8192` with `VACUUM` does.

**Consequence.** For card TW29 and the receipt's owner: a larger page, or a byte check that reads the schema leaves apart.
