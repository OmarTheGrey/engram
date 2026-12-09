---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/person-acts.ts
  - packages/core/src/plane/person-acts.ts
  - packages/core/src/plane/notices.ts
  - packages/server/src/routes.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/tools/local.ts
  - packages/cli/test/person-acts.test.ts
  - docs/tasks/TW62.md
  - "make test-one T=packages/cli/test/person-acts.test.ts"
supersedes: none
---

**What.** Card TW62: the eight acts ADR 0063 and ADR 0065 left to the person (and four more found) open to an agent under delegated authority through its MCP tool. Each names core's plan (`POST /acts/plan`, refused under `engram/delegated/plan` or `engram/delegated/stale`), is attested delegated, ends with a clause naming it the agent's act, and is a notice (`twin_notices`, `engram notices`, the profile) until seen. New routes: `/acts/plan`, `/notices`, `/notices/seen`, `/items/import`, `/keys/record`.

**Why.** The lead, 2026-12-09: "Any person only acts must be doable through the mcp, I said it must have everything no exceptions".

**Result.** Pilot-run code edited: `packages/core/src/plane/write.ts` (one reason's words), `plane.ts`, `index.ts`, `oracle.ts`, `dogfood.ts`, `policy/cedar.ts`, `policy/diff.ts`; `packages/server/src/routes.ts`, `contract.ts`, `app.ts`. Registered bytes: see `2026-12-09-tw62-finding-registered-bytes.md`.

**Consequence.** ADR XXXX; seven ADRs amended.
