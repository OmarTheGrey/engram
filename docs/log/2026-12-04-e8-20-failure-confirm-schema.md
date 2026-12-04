---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/agent.ts
supersedes: none
---

**What.** The first run through the MCP client refused every second call of an irreversible act: `invalid arguments: /confirm: must not have additional properties`.

**Why.** The dispatch checks the arguments against the tool's schema before it strips `confirm`, and the CLI tools' schemas forbid unknown properties; E8.18's own tools declare `confirm`.

**Result.** The adapter adds an optional `confirm` string to the schema of each tool with a plan; the act then runs only with its token.

**Consequence.** None beyond the adapter.
