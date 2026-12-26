---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/Log.tsx
  - packages/server/src/routes.ts
  - packages/server/src/contract.ts
  - test/e2e/govern.e2e.test.ts
supersedes: none
---

**What.** A log whose hash chain does not verify was first shown by the log page as not answered on this server.

**Why.** POST /audit/export answered a broken chain with the same 400 as a refused request; the screenshot script's own malformed checkpoint signature brought it out.

**Result.** The page shows an alert naming engram log verify as the next step. It first told the two apart by the message's words; since the independent review the route answers a broken chain with a code of its own, broken_chain, and the page reads that.

**Consequence.** A client of the route can tell a broken log from a refused request without reading prose; the message is unchanged.
