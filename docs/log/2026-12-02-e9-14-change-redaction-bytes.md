---
date: 2026-12-02
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/log/sqlite-bytes.ts
  - packages/core/src/receipt.ts
  - research/results/h3-erasure-residue.json
supersedes: none
---

**What.** Review finding E9.14-5 fixed: under redaction the log's own bytes are checked, and valid is reached only when a SQLite file shows no slack and an empty write-ahead log; a Postgres log is never valid.

**Why.** Card X19's row measures most erased content in those bytes, and the receipt said only that it may be there.

**Result.** `sqliteSlack` reads the file format: freelist pages, freeblocks with a non-zero body, fragments, non-zero unallocated bytes per b-tree page, WAL bytes. A probe found VACUUM alone leaves slack and `secure_delete` then VACUUM then a truncating checkpoint leaves none, and the canary with it; `reclaimSqlite` runs those three and `engram erase --reclaim` calls it. The limit, the verifier's note and ADR 0051's amendment say so.

**Consequence.** Receipts through the CLI need `--reclaim` to verify valid.
