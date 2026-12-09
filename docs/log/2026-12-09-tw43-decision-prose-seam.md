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

**What.** Prose reaches a screen only through `twinProseOf`: a labelled answer of path `answer` (card TW15's shape) the route carries as `prose`, or as `answer` when that is prose, stamped for this read and with a non-empty label. The MCP tool reads the same seam into `prose`.

**Why.** Card TW17 is built beside this card and owns the route. A named seam lets its output fill the screens with no change here, and a check in one place keeps prose from ever showing without its label or under another read's.

**Result.** With no responder, no screen shows prose (`twin-ask-prose` absent in Chromium; `prose: null` over MCP). TW17 had not merged at the rebase.

**Consequence.** If TW17 names the field otherwise, `twinProseOf` and `proseOf` in `tools.ts` are the two places to change.
