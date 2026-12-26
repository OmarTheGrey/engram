---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/landed.ts
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/lease.ts
  - packages/pi-extension/src/extension.ts
  - docs/postgres.md
supersedes: none
---

**What.** The third review's two blocking findings and its two points on the commit in doubt and the fence, each logged as a failure of today. Also: a handle that a bare `SET` changed says when a commit is in doubt; the CLI-supplied MCP tools word a lost log as the others do; the reconnection tests give a connection the time a full machine takes, since four of twenty-five took over a second by the driver alone.

**Why.** Pilot-run code edited: `plane/write.ts`, `plane/promote.ts`, `plane.ts`, `events.ts`, `db/transaction.ts`, `db/migrate.ts`, `db/postgres.ts`. Registered bytes: gv21-finding-registered-bytes-round-2, on the final tree.

**Result.** Each new test failed on the code before it.

**Consequence.** Not closed: a lease URL of its own beside a pooled one, which the run book states.
