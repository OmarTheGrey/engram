---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/lease.ts
  - packages/mcp/src/agent/kit.ts
  - packages/core/src/db/postgres-worker.ts
  - packages/core/src/plane/batch.ts
  - docs/postgres.md
supersedes: none
---

**What.** The second review's three blocking findings (the MCP retry, the lease after a restart, TLS in the run book) and its smaller points, each a failing test or probe first. Five `failure` entries of today and gv21-finding-second-review-small-points say what each was. A title of `lost-commit.test.ts` that contradicted its assertion is reworded, and ADR 0024 says that a batch of held statements shares one wait.

**Why.** Pilot-run code edited: `db/postgres.ts`, `db/postgres-worker.ts`, `db/db.ts`, `plane/batch.ts`. Registered bytes: gv21-finding-registered-bytes-round-2.

**Result.** Five of the fixes undone one at a time each fail the tests that hold them.

**Consequence.** Health reporting the log is gv21-failure-health-ok-of-an-ended-log. Not closed: a lease URL of its own beside a pooled one, which the run book states.
