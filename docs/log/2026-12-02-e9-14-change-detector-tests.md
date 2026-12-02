---
date: 2026-12-02
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/log/sqlite-bytes.test.ts
  - packages/core/src/log/sqlite-bytes.ts
supersedes: none
---

**What.** Verification finding E914V-3 fixed: one crafted SQLite file per detector of `sqliteSlack`.

**Why.** Each detector's mutant survived, since the receipt suite's files trip several at once.

**Result.** Free pages only (rows deleted under secure_delete: freelist only); a freed cell only (an UPDATE to a shorter value: one freeblock, the canary in it); unused page space only (the last-written cell deleted: unallocated only, the canary in it); and a clean file after VACUUM. Exact counts, so each detector's mutant is killed.

**Consequence.** Nothing.
