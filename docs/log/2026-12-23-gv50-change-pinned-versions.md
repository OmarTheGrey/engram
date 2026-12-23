---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/server/src/contract.ts
  - packages/server/src/routes.ts
  - packages/mcp/test/pinned-versions.test.ts
  - packages/server/test/errors.test.ts
  - sdk/openapi.json
supersedes: none
---

**What.** Item 5: the plans of memory_promote, memory_approve, memory_reject and memory_grants bind the item's version (`{ version }`), and each run sends it as `reviewed_version` or a grant change's `version`. POST /promote gains `reviewed_version` (to `Plane.promote`'s reviewed version, `engram/approval/stale`) and POST /grants `version` (`engram/grant/stale`), both optional and never stored. memory_resolve_finding's edit-scope takes a confirm token.

**Why.** A version written between a plan and its act would be acted on unseen (proposal 8).

**Result.** Per tool, a write between the plan and the confirm refuses the confirm and changes nothing; the routes refuse a moved pinned version; `make api` regenerated `sdk/` and `packages/ui/src/api/`. C7's four tools unchanged. Pilot-run code edited: `server/src/routes.ts`. Registered bytes: unmoved (optional fields absent from every fixture call).

**Consequence.** `errors.test.ts` pins five promote fields.
