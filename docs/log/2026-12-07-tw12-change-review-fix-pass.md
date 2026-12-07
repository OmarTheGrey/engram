---
date: 2026-12-07
author: claude-orchestrator
type: change
card: TW12
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/grant-facet.ts
  - packages/mcp/src/instructions.ts
  - packages/cli/src/tui/screens/grants.ts
  - packages/cli/test/grants-facet.test.ts
  - packages/mcp/test/twin-grant-facet.test.ts
supersedes: none
---

**What.** Card TW12's review fix pass closed all six findings: (1) closed facts left out unless `include_closed`, each marked; (2) `revoke: <holder>`; (3) "appends no event" now says a route with a store folder runs the sweep and adoption first; (4) instructions at 2,377 characters; (5) tests that a plan made as Dana confirms neither as Kim in core, nor as Sam on the CLI (another code), nor in Sam's MCP session (the token is the session's); (6) the grants screen's hint names "tab to Grant a facet".

**Why.** The independent review found nothing blocking.

**Result.** `make api`, `make skill`, the help and TUI goldens, the video and the screens regenerated. Pilot-run code edited: `packages/server/src/routes.ts`, `contract.ts` (descriptions and two optional fields). Registered bytes: rerun on 0746de61, `h1-gate-mutation-audit` (1dca01a6), `h1-policy-cases` (4421fd16) and `h1-consent-gate` (3b0a06f4) match MANIFEST, and `h1-leakage` holds at 1d695a56, so its cell and measurement stand.

**Consequence.** None beyond the card.
