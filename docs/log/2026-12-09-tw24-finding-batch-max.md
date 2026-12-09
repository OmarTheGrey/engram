---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW24
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/test/approve-batch.test.ts
  - packages/view/test/batch.test.ts
  - packages/ui/test/approvals-batch.test.ts
supersedes: none
---

**What.** The review's probe M1 staged 501 rows: `memory_approve_batch` planned them, then its confirmed act was refused whole, since `POST /approvals/batch` caps `planned` at `BATCH_MAX`, 500, and every surface sent the plan in one call (finding F1, blocking). The CLI and the inspector had the same gap.

**Why.** The cap bounds one transaction-heavy request; nothing split a larger plan, so an ingest of more than 500 rows could be planned and never acted on.

**Result.** `@engram/view` gains `actInSlices`: one POST per part of at most 500, the parts' answers joined (counts summed, a stop ending the act, `not_planned` only what no part named). The MCP tool, the CLI and the inspector use it under the one plan the person read; a 501-row test on each passes.

**Consequence.** Under delegation each part leaves its own notice, so a 501-row act leaves two.
