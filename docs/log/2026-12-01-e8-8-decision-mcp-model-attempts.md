---
date: 2026-12-01
author: claude-agent
type: decision
card: E8.8
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/server.ts
  - packages/mcp/test/review.test.ts
supersedes: none
---

**What.** The MCP approval tools are offered behind `--review`, in process only, and an approval or refusal through them is made as the launch actor with source model, which the plane denies under ADR 0026's reviewer rule; the deny event is the record of the attempt. `--review` with `--server` or ENGRAM_SERVER_URL is refused (review finding E8.8-3).

**Why.** MCP sessions act with source model by design (ADR 0022), and only a user-sourced reviewer may approve. Listing the queue lets an agent tell a person what waits; the plane keeps the decision.

**Result.** Tested in process: both attempts are deny events, the candidate stays held. Over `--server` a credentialed server replaces the sent source with its token's, so the guarantee does not hold there; hence the refusal.

**Consequence.** If an MCP session should ever approve, that is a change to ADR 0022's source rule, not to these tools.
