---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.10
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/E8.10.md
  - packages/server/src/routes.ts
supersedes: none
---

**What.** Card E8.10's Goal, Files, Steps and Acceptance are restated: `ui/` becomes `packages/ui/`, and the card adds the diff in core, one route in the server and its view logic in `packages/view`.

**Why.** The roadmap's v1 text named only `ui/` and kept other packages out of scope, but the inspector calls only the generated client, and no route served a scope as it stood at an earlier point. The round's addendum allows a missing route with its core call; logic stays in core (AGENTS.md rule 1).

**Result.** The card names a Playwright test, unit tests for the core function (erased items, validity windows, an item never readable in no count), route and view tests and `make api-check` as its acceptance, and h1-leakage as the one result row that moves, since its probes count every route.

**Consequence.** The leakage row is rerun and recorded in this card's PR.
