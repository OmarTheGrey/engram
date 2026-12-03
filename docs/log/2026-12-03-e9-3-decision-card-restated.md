---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.3
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/E9.3.md
  - packages/server/src/routes.ts
supersedes: none
---

**What.** Card E9.3's Files, Steps and Acceptance are restated: `ui/` becomes `packages/ui/`, and the card adds the source lineage, the open conflicts and a supersede resolution in core, with four routes in the server.

**Why.** The roadmap's v1 text named only `ui/` and kept other packages out of scope, but the inspector calls only the generated client, and no route serves the items a source gave rise to, the reads that returned them, or a conflict with a way to settle it. The round's addendum allows a missing route with its core call; logic stays in core (AGENTS.md rule 1).

**Result.** The card names a Playwright test on a fixture Knowledge workspace, unit tests for the core functions with disclosure cases, route tests and `make api-check` as its acceptance, and h1-leakage as the one result row that moves, since its probes count every route.

**Consequence.** The leakage row is rerun and recorded in this card's PR.
