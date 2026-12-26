---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV21
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/db.ts
  - packages/server/src/app.ts
  - packages/server/src/contract.ts
  - packages/server/src/guard-stats.ts
  - packages/server/test/errors.test.ts
supersedes: none
---

**What.** A served call whose log cannot answer, its database connection lost or its writer lease taken by another server, answers 503 with a new error code, `log_unavailable`, instead of 500 `internal`. Its message says whether anything was committed, or that it is not known when the `COMMIT` was on its way (`DbConnectionLostError.in_doubt`). The driver's words go to the operator's log only. A guard still answers an empty context, and the statistics count it as `unavailable`.

**Why.** A caller must know whether to repeat a write. A 500 with no internals hides that, and a claim that nothing was committed is false for one case no client can settle.

**Result.** Every route but health documents the 503 (OpenAPI regenerated); the CLI, the MCP tool and the kit no longer blame a deadline for a lost connection.

**Consequence.** Card GV25's fault of a lost connection asserts this code.
