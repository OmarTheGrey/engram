---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW24
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/approvals.ts
  - packages/core/test/unit/plane/approvals-batch.test.ts
  - packages/mcp/test/approve-batch.test.ts
supersedes: none
---

**What.** A batch act made under delegated authority ends with one notice event to the person: a `gate` allow under `engram/approval/batch-delegated`, naming no item and no scope, so only the person's own principal sees it, whose reason says "your agent, under your delegated authority, accepted (or rejected) N of the rows of batch X". `BatchDone.notice` carries its id; the MCP tool and the CLI name it.

**Why.** The lead's rule of 2026-12-09 asks, as the third means of accountability, a notice to the person until marked seen. Card TW62, which generalises card TW40's notices, had not merged into `post-dogfood` when this pass ended, so the act is recorded where the person can already list it: `engram events --attestations`, beside each decision's delegated attestation.

**Result.** Tests show the notice, its visibility to the person only, and none for the person's own act.

**Consequence.** Card TW62's notices projection should fold this rule in and add the seen mark.
