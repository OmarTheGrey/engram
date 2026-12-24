---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/test/guard-batch.test.ts
  - packages/core/src/plane/batch.ts
  - packages/core/test/unit/plane/batched-commit.test.ts
supersedes: none
---

**What.** The review's fix pass. `engram_doctor` states the session's own durability (`engram mcp --durability` carried on the tools' launch, passed to doctor; over --server a skip naming the server as the one to state it). One guard's record throwing in a batch's transaction now fails that guard alone, the rest decided again by the single path. The durability wording in AGENTS.md, CLAUDE.md and durability.ts says what doctor can know; hasLog's JSDoc is back on hasLog.

**Why.** One blocking defect and four smaller points of the independent review; each has its own failure, finding or decision entry of the same date.

**Result.** Each fix behind a test that failed first: tools.test.ts and guard-batch.test.ts in the CLI, batched-commit.test.ts on SQLite and embedded Postgres.

**Consequence.** Card GV2's harness host info carries `durability` whatever the flags (finding of the same date).