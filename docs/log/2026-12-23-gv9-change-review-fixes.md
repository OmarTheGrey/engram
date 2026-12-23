---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/core/src/log/chain.ts
  - packages/core/src/log/redact.ts
  - packages/core/src/log/verify.ts
  - packages/server/src/contract.ts
  - packages/server/src/openapi.ts
  - packages/core/test/db/schema-v2.test.ts
  - packages/core/test/unit/log/drift.test.ts
supersedes: none
---

**What.** The review's fixes, tests first: `Category` at most 64 characters; the label committed as chain parts where held and dropped by an erasure, with the offboarding's sentence naming it; `withEventVersionRule` and `crossFieldRules` so `EventView` and the OpenAPI components keep the cross-field rules; both label columns `COLLATE "C"` on Postgres; the version 1 log test against a golden from the pre-card commit, OK under its signed checkpoint.

**Why.** Two blocking defects and the non-blocking points of the independent review.

**Result.** Pilot-run code edited: chain.ts, redact.ts, verify.ts (unlabelled events unchanged). Registered bytes: the golden equality shows unlabelled logs unchanged; the 14 fixture replays and `make bench BENCH=gatemem` rerun, each exit 0 with 0 new calls.

**Consequence.** Card GV10 inherits the label-laundering finding.
