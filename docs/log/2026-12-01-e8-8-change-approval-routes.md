---
date: 2026-12-01
author: claude-agent
type: change
card: E8.8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/server/src/contract.ts
  - packages/server/test/contract.test.ts
  - sdk/openapi.json
supersedes: none
---

**What.** Three routes over card E2.19's queue: `POST /approvals` (Plane.approvals at the server's clock), `POST /approvals/approve` (Plane.promote with review, pinned by `reviewed_version`) and `POST /approvals/refuse` (Plane.refuse); `make api` regenerated the contract and both clients.

**Why.** ADR 0053 leaves every surface to this card; the handlers hold no policy logic (rule 1).

**Result.** Six contract tests, red first on 404: the routed approver sees the request with its route and expiry, an outsider none, no event appended; approval is one promote allow; a reviewer the route does not name, a stale version and the writer are denied under `engram/approval/route`, `engram/approval/stale` and `engram/promote/reviewer`; a refusal retires the candidate under `engram/approval/refused`; an empty reason is 400; a request past its expiry is due, and an approval then records it expired. Dropping the handler's version pin failed the stale test. `make api-check` exits 0.

**Consequence.** The CLI, MCP and the inspector call them.
