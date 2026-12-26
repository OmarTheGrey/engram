---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV58
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/durability.ts
  - packages/core/test/db/durability-unsynced.test.ts
  - packages/cli/src/doctor.ts
  - packages/cli/test/guard-batch.test.ts
supersedes: docs/log/2026-12-26-gv57-finding-doctor-reads-no-fsync.md
---

**What.** A Postgres server run with `fsync` or `full_page_writes` off is reported as `unsynced`, a warning, by `engram doctor`, `engram_doctor` and GET /viewer. It was reported as `full`: a commit survives a power loss.

**Why.** Found by reading in card GV57, and shown by a run here: with `fsync` off the report said `full`.

**Result.** The new mode is its own rather than `other`, whose words are that what survives is not stated; here it is known. The reading is one statement, as before. Servers that sync are reported as before. Pilot-run code edited: durability.ts, which no registered run calls. Registered bytes: none can move.

**Consequence.** The answer of GET /viewer has one more value. `research/configs/durability.json` is unchanged, since the pre-registration names it.
