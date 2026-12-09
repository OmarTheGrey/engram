---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW43
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/view/src/twin-ask.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** Prose reaches a surface only through `twinProseOf`: a labelled answer of path `answer` the route carries as `prose`, or as `answer` when that is prose, with a non-empty label and bound to this answer as a label must be (read, person, asker, cited ids among the evidence). `twin_ask` shows it under its label inside the memory tag. Each citation of an evidence row links to the row: a link that focuses it in the inspector, `[n]` keyed to the row's number in the terminal.

**Why.** Card TW17 is built beside this card and owns the route. A named seam lets its output fill the surfaces with no change here.

**Result.** With no responder, no surface shows prose. TW17 had not merged at the last fetch.

**Consequence.** If TW17 names the field otherwise, `twinProseOf` is the one place to change.
