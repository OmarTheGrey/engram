---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW9
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0021-twin-scopes-and-grants.md
  - packages/core/src/twin/interview.ts
  - packages/server/src/routes.ts
  - packages/pi-package/src/interview.ts
supersedes: none
---

**What.** Where the interview lives, recorded as ADR 0021's amendment: the script in core, two routes every surface calls, the person's own surfaces (CLI, terminal interface, inspector, pi's `/engram-interview`), and the agent's (MCP tools and prompt).

**Why.** The card asked for the script in core and surfaces; a route was needed because the inspector calls only routes and cannot import core, and putting the answer's write in core keeps the replace rule out of the surfaces (AGENTS.md rule 1).

**Result.** One script, one write path: `answerInterview` reads the person's profile and makes one `Plane.write`. Two MCP tools, not one, so the listing reads read-only and writing apart. A template alone does not keep ADR 0021's promise, since a model relaying answers writes `model`.

**Consequence.** Card TW27's handover interview adds its script to the same module.
