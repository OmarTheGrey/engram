---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/mcp.ts
  - packages/cli/src/tools/local.ts
  - packages/cli/src/serve.ts
  - packages/core/src/plane/batch.ts
  - packages/core/src/db/transaction.ts
supersedes: none
---

**What.** The final review's non-blocking points. Over --server, `engram_doctor` skips durability honestly, but `engram serve` reports its `--durability` nowhere (not GET /viewer, not the guard stats), so an agent cannot check it (F4). `serversDurability` (local.ts:102) skips the check but keeps the answer's text, which can say "a check failed" with none shown. `batch.ts` (300 to 307) replaces a record's error with RecordFailed, so a batch-only failure loses it, uncounted.

**Why.** Round 1's blocking finding is fixed: `--durability` reaches LaunchFlags, DOCTOR.run and the opener alike; both new tests pass. The record-failure decision is sound: a throw precedes COMMIT and a lost Postgres connection closes the Db.

**Result.** Nothing changed at the merge.

**Consequence.** GV51 or GV23: state the mode on GET /viewer or POST /guard/stats and have doctor read it; recompute doctor's summary; keep the error as RecordFailed's cause and count redecided batches. GV7's bounded wait covers the extra single-path round.
