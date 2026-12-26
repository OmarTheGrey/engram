---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/server/test/health.test.ts
  - packages/mcp/test/log-lost.test.ts
  - docs/postgres.md
supersedes: none
---

**What.** GET /health answered `ok` on a server that another one had deposed, and on one whose Postgres handle had closed for good. The run book said so, and left it. Over MCP, `memory_context` reported the plane as `ok` beside empty scopes.

**Why.** The route asked nothing of the workspace, and an earlier pass took documenting that for enough.

**Result.** The two states are known in the process without asking the log (`Db.ended`, the lease's state), so health answers 503 `lease_lost` or `log_unavailable`, `memory_context` gives the same code, and the terminal interface no longer calls such a server unreachable. With the fix undone the tests fail.

**Consequence.** A database that is away for now is still `ok`: a server taken out of service for it would get no call to connect again with. The operator watches the 503 answers for that.
