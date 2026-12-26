---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/test/db/settle.test.ts
  - packages/mcp/src/agent/kit.ts
  - packages/mcp/test/log-lost.test.ts
supersedes: none
---

**What.** A commit the server was still working on when its caller gave up: the agent was told to look first, `memory_events` showed nothing, and the write made again stood beside the first once that commit ended. Two active items with one text.

**Why.** The second review's advice took an empty look for proof. A read takes no lock, so it could come before the commit's end.

**Result.** After a loss in doubt the handle's next call waits for the log's lock, five seconds at most, or fails saying to wait. Over MCP a `memory_write` is made again under the id it had, which leaves one memory in either case. The test holds the commit by another session's lock, so no timing decides it.

**Consequence.** Another process does not wait. The run book says so.
