---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/contract.ts
  - packages/view/src/view.ts
  - packages/cli/src/tools/context.ts
supersedes: none
---

**What.** The option's signal is one optional field of GET /viewer, `noninterference: true`, present only under the option. The inspector asks it when a read's counts come back null; the MCP tools read the launch flag or the signal; the terminal interface, which runs commands and never asks GET /viewer, words missing counts so they are true either way.

**Why.** An optional field keeps every route's bytes as before without the option (the plan's rule 7, first case), and GET /viewer is the route every client already asks first. Asking it from the terminal interface would add a call to every screen for one sentence; a sentence true in both cases says no less.

**Result.** `make api` adds the field and nothing else to the generated files.

**Consequence.** A new client of a field the option removes reads the signal or words its absence truthfully both ways.
