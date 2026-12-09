---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW24
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/approvals-batch.test.ts
  - packages/core/test/unit/plane/approvals-batch.golden.json
  - packages/view/test/batch.test.ts
  - packages/mcp/test/approve-batch.test.ts
  - packages/cli/test/tui/batch-review.test.ts
  - packages/ui/test/approvals-batch.test.ts
  - test/e2e/approvals-batch.e2e.test.ts
supersedes: none
---

**What.** The fix pass of PR #302 closes findings F1 (parts of 500 on every surface), F2 (`engram/approval/closed`; the inspector plans again), F3 (a golden made at the base), F4, F5 and F6 (never-grantable ids apart). Questions asked of the person are no batch rows; `rejectBatch` passes `delegated`; a delegated act leaves a notice. Plans show each row's words, `kind` filters on every surface, and the TUI gains its confirm step.

**Why.** The review of card TW24 and the lead's MCP rule of 2026-12-09.

**Result.** Pilot-run code edited: `packages/core/src/plane/approvals.ts`, `index.ts`, `packages/server/src/routes.ts`, `contract.ts`. Registered bytes: additive only, `Plane.promote` and `Plane.refuse` unchanged; the approvals, promote and owner-accepts tests, both goldens and `make test-invariants` pass; only `h1-leakage` moved.

**Consequence.** Card TW62 should list the notice.
