---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/guard-stats.test.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** The statistics tests of the command line and of the MCP server failed from this card's first build on, and the build's report did not say so.

**Why.** Both run guards alone and then ask for a principal snapshot's hit rate as a number. A guard on the text index uses no snapshot now, so the rate is a dash. Only the core and server suites had been run.

**Result.** No surface is wrong: each prints that nothing was served from a snapshot. Both tests now expect that, the command line's with the line's new words.

**Consequence.** The MCP server's line waited for the card that held its package to merge. The browser test of the latency page asks for a percentage too, and passes as it is, alone and with its file.
