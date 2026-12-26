---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/pi-extension/src/extension.ts
  - packages/mcp/src/agent/tools.ts
  - packages/core/src/plane/promote.ts
supersedes: none
---

**What.** The fourth review's leak (gv21-failure-adoption-told-to-a-colleague) and its four smaller points. pi's `memory_explain` and `twin_answer_evidence` showed the model the database's address; every tool there now speaks core's words. A lost read was told not to be made again by its message and to be asked once more by its `next:` line; both say to ask again. An `item_id` from before an MCP restart was answered with advice that stored the memory twice; it says to look for that id first.

**Why.** Each surface worded a loss for itself.

**Result.** `Plane.promote` reads the items its answer names by their keys. The third review's version read every item under the log's lock, for as long as the log is large.

**Consequence.** Pilot-run code edited: `plane/promote.ts`, `plane.ts`, `events.ts`, `reason-context.ts`.
