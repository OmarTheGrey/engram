---
date: 2026-12-01
author: claude-agent
type: decision
card: E8.8
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/mcp.ts
  - packages/cli/test/mcp-server-source.test.ts
supersedes: docs/log/2026-12-01-e8-8-decision-mcp-model-attempts.md
---

**What.** `engram mcp --review` is allowed with `--server` again, under the model-key check, no longer refused by itself: the approval tools are offered behind `--review`, and every approval or refusal through them is made with source model, in process and over a server alike, so the plane denies it under ADR 0026's reviewer rule and the deny is the record.

**Why.** With the startup check, a served MCP's calls are model-sourced, so the refusal of E8.8-3's first fix is no longer needed; either was allowed, and one rule for every tool is simpler than a second for three.

**Result.** Tested over a credentialed server with a model key: `memory_approve` answers `engram/promote/reviewer` and the candidate stays held. The earlier refusal and its test are removed.

**Consequence.** An MCP session approving would need ADR 0022's source rule changed, not these tools.
