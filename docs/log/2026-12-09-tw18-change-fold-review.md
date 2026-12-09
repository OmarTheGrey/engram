---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/person-acts.ts
  - packages/core/src/plane/hold.ts
  - packages/server/src/routes.ts
  - packages/core/test/unit/plane/answer-hold.test.ts
  - packages/server/test/hold.test.ts
  - packages/mcp/test/hold.test.ts
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** The fold review's points closed, failing tests first. `plans.holdEdit` hashes the whole reply (answer, citations, gaps, conflicts), as `holdPlanOf` and the edit's check do, and POST /acts/plan and the MCP tool send it: an edit whose lists differ from the plan's is stale over HTTP and refused at the token over MCP. A release's or edit's plan is asked after the write gate (`planAfterGate`, `checkWrite` as a hold act), so a gate refusal keeps its own rule. POST /acts/plan gives the content actor no plan. Generator 9 moves an answer before a stale act when none has moved; its stale floor is one in five runs. ADR 0053 and ADR 0071's TW18 section corrected.

**Why.** The fold's review.

**Result.** The hold suites pass; generator 9 at 300 runs: 142 stale refusals on SQLite, 31 on Postgres.

**Consequence.** No word of an edit leaves unplanned.
