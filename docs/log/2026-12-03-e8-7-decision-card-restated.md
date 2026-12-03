---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/E8.7.md
  - packages/server/src/routes.ts
supersedes: none
---

**What.** Card E8.7's Files, Steps and Acceptance are restated: `ui/` becomes `packages/ui/`, and the card adds a projection and a resolve call in core and two routes in the server.

**Why.** The roadmap's v1 text named only `ui/` and kept other packages out of scope, but the inspector calls only the generated client, and no route served open findings or a resolve action. The round's addendum allows a missing route with its core call; logic stays in core (AGENTS.md rule 1).

**Result.** The card names a Playwright test, unit tests for the projection, route tests and `make api-check` as its acceptance, and h1-leakage as the one result row that moves, since its probes count every route.

**Consequence.** The leakage row is rerun and recorded in this card's PR.
