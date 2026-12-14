---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/noninterference.ts
  - packages/cli/test/mcp-noninterference.test.ts
  - packages/cli/test/client.test.ts
supersedes: none
---

**What.** The second review found that `engram mcp --noninterference` still answered whole-log facts through the CLI's own tools, which run commands on the log and never pass through the route transform: the chain's size and head from log verify and checkpoint, ropa's counts, another principal's key and its owner.

**Why.** The option was wired into the opener only, so it reached the routes and not the tools that bypass them.

**Result.** Every listed tool is now classed: 63 agent profile tools and 5 CLI tools from routes, 6 from the caller's own data, 5 refused with a next line (and the whole-log audit report), 4 stripped, discover a listed limit. A pair-of-logs test shows each leak without the option and none with it; the stdio listing fails on an unclassed tool.

**Consequence.** A new CLI tool cannot compile without its class.
