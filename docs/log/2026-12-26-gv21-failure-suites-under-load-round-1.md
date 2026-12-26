---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/cli/test/tui/twin.test.ts
  - test/e2e/mcp.e2e.test.ts
  - packages/core/test/db/single-writer.test.ts
supersedes: none
---

**What.** Runs of whole projects for the fix pass, nine other agents on the machine, failed on time limits: `cedar.test.ts`, `secrets.test.ts`, `guard-harness.test.ts` (Postgres), the terminal twin screen (its second failure and a locked file followed from the first), a server leakage test and the Codex hook's end-to-end test. This card's own test of two databases ran past 200 seconds.

**Why.** Limits of 30, 90 and 300 seconds under a full processor. The two-database test dropped a database, which waits for every session of the server.

**Result.** Each file passes alone at its unchanged limit. The two-database test uses `template1` and drops only its schema; its longer limit is gone. The wire proxy counted a large batch's chunks as exchanges on a slow machine; it now holds chunks longer while it counts.

**Consequence.** None further.
