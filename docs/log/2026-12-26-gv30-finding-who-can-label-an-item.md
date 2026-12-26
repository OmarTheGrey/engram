---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV30
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/contract.ts
  - packages/cli/src/commands.ts
  - packages/core/src/portable.ts
  - packages/kit/src/index.ts
  - README.md
supersedes: docs/log/2026-12-26-gv30-finding-no-surface-labels-an-item.md
---

**What.** Today a program can label a single item, and a person cannot. `POST /items` takes a whole item, and so does the generated client.

**Why.** The superseded entry said no request body holds a label. It rested on the schema's named fields; this body is a free record. The coordinating session caught it.

**Result.** Run on a scratch workspace, a reader cleared to `normal`: a labelled item kept from that reader over HTTP and the client. No flag, MCP tool, pi tool, kit field or inspector page states one; `engram write --file` stamps schema version 1, so a labelled item is denied. A bundle row and a store file in Engram's format bring theirs. An update that left the label out was allowed, and the reader was then given the item.

**Consequence.** Card GV62 closes the update; card GV11 brings the surfaces.
