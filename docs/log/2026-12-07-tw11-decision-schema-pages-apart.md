---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: TW11
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/log/sqlite-bytes.ts
  - packages/core/src/receipt.ts
  - packages/core/test/unit/log/sqlite-bytes.test.ts
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** The receipt's byte scan counts the schema b-tree's pages with dirty unallocated space apart (`schema_unallocated_pages`) and names them in the `bytes` check's detail, instead of counting them as slack; every other page, and the schema pages' freeblocks and fragments, are judged as before.

**Why.** Migration 10's table splits the schema table's leaf, and after the reclaim's VACUUM the left leaf keeps stale bytes of DDL that repeated VACUUM does not clear (card TW8's review saw the same). The alternatives: keep withholds in the log with no table, or change the page size at reclaim. Neither the check nor the reclaim is weakened for rows: erased content never lives in the schema table.

**Result.** The erase and receipt tests answer `valid`; the scan test fails on the old scanner.

**Consequence.** Later tables need no workaround.
