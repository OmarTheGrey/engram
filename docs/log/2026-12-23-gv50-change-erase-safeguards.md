---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/person-acts.ts
  - packages/core/src/plane/person-acts.ts
  - packages/core/src/plane/offboard.ts
  - packages/server/src/routes.ts
  - packages/server/src/erase.ts
  - packages/server/src/contract.ts
  - packages/cli/src/tools/workspace.ts
  - packages/mcp/src/agent/profile.ts
  - packages/core/test/unit/plane/offboard-plan.test.ts
  - packages/server/test/operations.test.ts
  - docs/decisions/0071-every-person-act-through-the-mcp.md
supersedes: none
---

**What.** Item 4: `plans.offboard` words an offboarding as it stands (items erased, roles handed over), served by POST /acts/plan as act `offboard`. `offboard` takes the surface's delegation: a delegated act naming no plan or a stale one is refused (`engram/delegated/plan`, `/stale`) after the membership and source rules; the current plan erases and the begun reason carries ADR 0071's clause. POST /erase passes the delegation and refuses a self-asserted actor 403 `unverified_actor`; `memory_erase` shows and sends the plan, and the MCP loopback profile refuses it. New request fields set by the noninterference kit. ADR 0071 amended.

**Why.** The one irreversible act had none of the safeguards (proposal 9).

**Result.** Core tests on SQLite and embedded Postgres; served tests with a delegate key. Pilot-run code edited: `plane/offboard.ts`, `server/src/routes.ts`. Registered bytes: h3-erasure-receipt reran, 1c595a12, unchanged.

**Consequence.** The person's own offboarding reads as before.
