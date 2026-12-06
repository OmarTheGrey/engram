---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/log/sqlite-bytes.ts
  - packages/core/test/unit/log/sqlite-bytes.test.ts
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** Migration 10's table tipped SQLite's schema table past one leaf page, and after `PRAGMA secure_delete = ON` and `VACUUM` one schema leaf keeps stale cell pointers (two-byte offsets) in its unallocated space, so the erasure receipt's byte check answered `unchecked`.

**Why.** A probe printed the page: a schema leaf of 13 cells, non-zero bytes right after its pointer array. Any table of reasonable size added after migration 9 does it, with or without an index; a second VACUUM leaves the same bytes.

**Result.** `sqliteSlack` no longer reads the schema b-tree's pages (page 1 and the pages it reaches) for unallocated bytes; they hold DDL, never a row. A test of a multi-page schema scans clean, and a freed row's bytes in such a file are still found; it fails on the old scanner.

**Consequence.** Cards adding later tables meet no such failure.
