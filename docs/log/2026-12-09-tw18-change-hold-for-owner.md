---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/hold.ts
  - packages/core/src/plane/answer-record.ts
  - packages/core/test/unit/plane/answer-hold.test.ts
  - test/e2e/twin.e2e.test.ts
  - packages/mcp/test/hold.test.ts
  - packages/server/test/hold.test.ts
  - "make test-one T=packages/core/test/unit/plane/answer-hold.test.ts"
  - "make test-invariants"
supersedes: none
---

**What.** Card TW18 built: review-first marks (migration 13, registered for erasure), the hold in card TW17's responder, the owner's release, edit and decline, the asker's deliveries; seven routes; MCP `twin_hold`, `twin_held`, `twin_delivered` (delegated, confirm tokens, notices); `engram twin hold|held|delivered`; the terminal's queue and profile; the inspector's held answers; leak probes; a delegation-invariant generator; ADR 0053 and 0060 amendments.

**Why.** ADR 0063 decision 7, the plan's section 8, and the lead's rule of 2026-12-09.

**Result.** Pilot-run code edited: `packages/core/src/plane/approvals.ts`, `promote.ts`, `write.ts`, `twin-answer.ts`, `index.ts`, `dogfood.ts`, `side-tables.ts`, `db/migrate.ts`; `packages/pi-extension/src/extension.ts`, `twin-answer.ts`; `packages/server/src/routes.ts`, `contract.ts`. Registered bytes: `make bench BENCH=gatemem` and the `RUNNER_FIXTURES` replays made 0 new calls; none moved (14 configs, corrected by the fix pass). Only `h1-leakage.json` moved, by its script.

**Consequence.** Card TW62 folds the notice in; a twin that acts builds on this hold.
