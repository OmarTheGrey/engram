---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW24
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/approvals.ts
  - packages/core/test/unit/plane/approvals-batch.test.ts
supersedes: none
---

**What.** Card TW16, merged on `post-dogfood` while card TW24 was in review, holds a colleague's question as a candidate of kind `external` in the person's scope, which opens a request in the same queue. A batch filter by kind `external`, or any filter its item happened to match, would have planned it as an ingest row, and a batch rejection would have declined it through `Plane.refuse` without TW16's delegated check.

**Why.** `ownPending` and `checkAct` skipped drift restores only.

**Result.** Both now pass over a request with `ask` set; a test asks a question under the twin profile and finds it in no plan and refused in any act. `rejectBatch` passes the route's `delegated` flag to `Plane.refuse`, as the single refusal does.

**Consequence.** A question is answered or declined one by one, on its own route.
