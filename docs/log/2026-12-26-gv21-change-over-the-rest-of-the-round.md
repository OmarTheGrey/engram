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
  - packages/core/test/db/embedded-postgres.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** Card GV21 moved over the rest of the round: cards GV57, GV63, GV35, GV34, GV24, GV65 and GV62. Card GV24's two routes, `guardViewAs` and `guardWithheld`, are named among those that change nothing, so a call lost on them is told to be made again. The embedded test server takes a port (card GV57) and a certificate (this card) together.

**Why.** Each card was written on its own base; the list of routes is by hand, and a test compares it with the MCP tools marked read only.

**Result.** This card's own tests pass on the moved tree.

**Consequence.** The case left open is item 21 of card GV54.
