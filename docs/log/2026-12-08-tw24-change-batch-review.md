---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW24
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/approvals-batch.test.ts
  - packages/server/test/contract.test.ts
  - packages/cli/test/review-batch.test.ts
  - packages/mcp/test/approve-batch.test.ts
  - packages/ui/test/approvals-batch.test.ts
  - "make test-one T=packages/core/test/unit/plane/approvals-batch.test.ts"
supersedes: none
---

**What.** An ingest batch is a filter on the approval queue (batch and reader from each row's ref, or twin facet). Core plans a batch (counts by kind, holds first, what becomes grantable) and acts on exactly the planned requests through `Plane.promote` and `Plane.refuse`, one event each, pinned to the version shown, on `POST /approvals/batch`, `engram review`, `memory_approve_batch` and the inspector's queue.

**Why.** Card TW24: hundreds of staged candidates need review without a blind bulk accept.

**Result.** The acceptance test passes; `approvalQueue` and `Plane.approvals` are unchanged for a call without a filter. Pilot-run code edited: `packages/core/src/plane/approvals.ts`, `packages/core/src/index.ts`, `packages/server/src/routes.ts`, `contract.ts`. Registered bytes (added in the fix pass, finding F5): additive only, `Plane.promote` and `Plane.refuse` unchanged, pinned by `approvals.test.ts`, `promote.test.ts`, `owner-accepts.test.ts`, the `ask-owner` and `approvals-batch` goldens and `make test-invariants`.

**Consequence.** Cards TW22 and TW23's readers' batches are reviewable by reader.
