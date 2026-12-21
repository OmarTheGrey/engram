---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/contract.ts
  - packages/view/src/view.ts
  - packages/ui/src/data.ts
  - packages/cli/src/tools/workspace.ts
  - packages/server/src/disclosure.ts
supersedes: none
---

**What.** The third review found surfaces saying untrue things under the option: the inspector and the terminal interface said a read predates the counted format, screens printed "event undefined", a subject report's note said items out of reach are counted, and the MCP export tools were silent on what was left out.

**Why.** No surface could tell the option from an older server: the server gave no signal.

**Result.** GET /viewer answers `noninterference: true` under the option and nothing otherwise. The inspector asks it when counts come back null; the MCP tools read it; the terminal interface, which does not ask, words missing counts so they are true either way; every view names an event by its id where no seq is answered; the server rewords the subject report's note. One test per surface.

**Consequence.** A client that shows a field the option removes must read the signal.
