---
date: 2026-12-06
author: claude-orchestrator
type: change
card: TW8
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/confirm.ts
  - packages/core/src/policy/confirm.ts
  - packages/core/test/unit/plane/confirm.test.ts
  - packages/server/test/confirm.test.ts
  - packages/mcp/test/confirm.test.ts
  - packages/core/test/property/delegation.test.ts
  - "make test-one T=packages/core/test/unit/plane/confirm.test.ts"
supersedes: none
---

**What.** ADR 0063 decision 5 as code: `Plane.confirm` and `checkConfirm`, `POST /twin/confirm` and its check, `engram twin confirm`, the MCP tool `twin_confirm` (form elicitation under the option), the terminal interface's Confirm a guess, the inspector's Confirm as mine; `confirmation.delegated` built; generator 4 of the delegation invariant; ADR 0067.

**Why.** A twin's guess could never be shared, even once its person agreed.

**Result.** Acceptance 11 of 11; a server probe shows no agent route reaches a grantable statement. Pilot-run code edited: `plane.ts`, `index.ts`, `plane/write.ts` (a refusal may name no scope), `policy/options.ts`, `policy/cedar.ts`, `portable.ts`, `twin/slots.ts`, `twin/profile.ts`, `schema.ts` (a comment), `server/src/routes.ts`, `contract.ts`. Registered bytes: `2026-12-07-tw8-finding-registered-rows.md` and the measurement entry of `h1-leakage`.

**Consequence.** Card TW10 builds on the confirm action.
