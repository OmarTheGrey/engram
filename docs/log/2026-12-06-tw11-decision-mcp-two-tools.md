---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW11
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** Two MCP tools in the twin toolset: `twin_withhold` (an item, a facet, or `pause: true`; the authority side) and `twin_withholds` (the list, with `release` and `resume` arguments that are the person's acts and refused to the agent; the content side).

**Why.** The twin toolset's descriptions share 2,000 characters among every twin card; five tools would have spent most of what was left (625 characters). Card TW40's `memory_consent` set the pattern of a list tool whose lifting argument is refused.

**Result.** 368 characters for both; the twin toolset at 1,743 of 2,000. The server instructions name `twin_withhold` among the governance tools, with one short line, within their 2,500 characters.

**Consequence.** Cards TW8, TW12 and TW13 share the remaining 257 characters.
