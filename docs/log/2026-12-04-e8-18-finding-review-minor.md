---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/agent-fixes.test.ts
  - packages/mcp/src/agent/kit.ts
  - packages/cli/src/mcp-tools.ts
supersedes: none
---

**What.** Review findings 7 to 9: the replay tools' examples were not valid calls; a model lint's words showed in findings, conflicts and events; tokens were never dropped; --http with credentials fell back silently; --toolsets knew no extra tool's toolset.

**Why.** Each was a small gap the review found.

**Result.** Examples pass their schemas; model and NLI lint messages, evidence and reasons are withheld; expired tokens are dropped and a session holds at most 256; --http prints the fallback notice; the CLI's registry `mcp-tools.ts` feeds extraTools and --toolsets. Each test fails with its fix reverted.

**Consequence.** Card E8.20 adds tools to `mcp-tools.ts` with no edit to `engram mcp`.
