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

**What.** The MCP approval tools are offered behind `--review`, and an approval or refusal through them is made as the launch actor with source model, which the plane denies under ADR 0026's reviewer rule; the deny event is the record of the attempt.

**Why.** MCP sessions act with source model by design (ADR 0022), and only a user-sourced reviewer may approve. Listing the queue to an agent helps it tell a person what waits; letting the attempt through to the plane keeps the decision in core.

**Result.** Tested: both attempts are deny events, the candidate stays held.

**Consequence.** If an MCP session should ever approve, that is a change to ADR 0022's source rule, not to these tools.
