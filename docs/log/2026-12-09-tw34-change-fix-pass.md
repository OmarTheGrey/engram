---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW34
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/attestations.ts
  - packages/core/src/plane/disclosures.ts
  - packages/server/src/auth.ts
  - packages/server/src/routes.ts
  - packages/view/src/view.ts
  - packages/view/src/disclosures.ts
  - packages/mcp/test/auth.test.ts
  - packages/server/test/auth.test.ts
  - "make test-one T=packages/server/test/auth.test.ts"
supersedes: none
---

**What.** The fix pass of PR #298 closed the review's six findings: (1) `act` gated apart from the issuer and subject by a flag `acts`, set by two routes to `selfAsserted !== true`, so `memory_events attested:true` shows it, tested over `engram mcp --http` with a JWT, with a skill example; (2) the biome failure in `auth.test.ts`; (3) the merged typecheck break, fixed by carrying `act` in card TW14's `Verification`, naming the acting agent; (4) the view checks each name it reads back, and the terminal and `engram events --attestations` print through their safe helpers; (5) `identifier` refuses `\p{Cf}`, `\p{Zl}` and `\p{Zp}`; (6) a legend under the inspector's acting agent row.

**Why.** The lead's rule: everything reachable over the MCP.

**Result.** Pilot-run code edited: `plane/attestations.ts`, `server/src/auth.ts`, `routes.ts`. Registered bytes: see the measurement entries of this date.

**Consequence.** ADR 0066 and 0042's amendments and consistency row I15 say who sees `act`.
