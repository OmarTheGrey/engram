---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW8
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/erase.test.ts
  - packages/cli/test/tools.test.ts
  - packages/core/src/log/sqlite-bytes.ts
supersedes: none
---

**What.** The first build kept the link in a side table, `confirmations` (migration 10). Three receipt tests in `packages/cli/test/erase.test.ts` and one in `tools.test.ts` then failed: `engram verify-receipt` answered `unchecked`, "1 with unallocated bytes", where it had answered `valid`.

**Why.** On a fresh log the schema table held 26 entries in one page. The new table pushed it to 30 and past page 1; after `secure_delete` and `VACUUM` SQLite leaves stale cell bytes (an old pointer array and a schema cell) in the second schema page's unallocated space, which the byte check counts. A table with no index, or `WITHOUT ROWID`, still overflowed. Measured with a scratch test, then removed.

**Result.** The table was dropped for a projection (the decision entry); the four tests pass.

**Consequence.** The next card that adds a table meets the same check (the finding entry).
