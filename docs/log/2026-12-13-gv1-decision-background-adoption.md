---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV1
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/cli/src/serve.ts
  - packages/server/test/guard-route.test.ts
supersedes: none
---

**What.** The background adoption is core's `syncBeforeRead` as the store's owner at the server's clock: the owner's sweep, then the adoption, as the owner's own read runs first. One pass at a time; a pass asked for during one joins it. The opener builds it when asked (`WorkspaceOptions.adoption`): `engram serve` asks; a one-shot command and `engram mcp` over stdio do not, and their guard answers `adoption: null`.

**Why.** No reader is behind a background pass, so the owner's sync changes nothing a read would not; RV5 allows a sweep at the surface's own clock. A pass in a one-shot process would race the command's own guard.

**Result.** The route test drives the interval on an injected clock; a running pass ends before the log closes.

**Consequence.** An MCP session over stdio sees a store folder's new records only after `memory_read`; card GV23 or GV38 may start the loop there.
