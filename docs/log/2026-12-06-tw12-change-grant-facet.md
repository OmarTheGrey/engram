---
date: 2026-12-06
author: claude-orchestrator
type: change
card: TW12
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/grant-facet.ts
  - packages/core/test/unit/twin/grant-facet.test.ts
  - packages/core/test/property/grant-facet.test.ts
  - packages/server/src/routes.ts
  - packages/cli/src/commands.ts
  - packages/mcp/src/agent/tools.ts
  - "make test-one T=packages/core/test/unit/twin/grant-facet.test.ts"
supersedes: none
---

**What.** Card TW12: `planFacetGrant` and `grantFacet`, `Plane.changeGrants`'s version (`engram/grant/stale`), `POST /twin/grants`, `engram grants --facet` with its TUI form, `twin_grant_facet`, the skill.

**Why.** Grants were one item at a time (`01-current-state.md`, G1).

**Result.** Acceptance (4 cases), 13 cases, a property and surface tests pass. Pilot-run code edited: `packages/core/src/policy/grants.ts`, `plane/grants.ts`, `plane.ts`, `index.ts`, `dogfood.ts` (one rule id), `packages/server/src/routes.ts`, `contract.ts`. Registered bytes: `h1-policy-cases` (4421fd16), `h1-consent-gate` (3b0a06f4), `h1-secret-guard` (3a07bb48) and `h1-crosswalk` (280706ea) rerun by their scripts match MANIFEST; so does `h1-gate-mutation-audit` (1dca01a6), rerun on the committed tree; only `h1-leakage` moves.

**Consequence.** Card TW60 can ask facets that were granted.
