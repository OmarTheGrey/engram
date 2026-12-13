---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/mcp.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** `engram mcp` ran no background adoption, over stdio or `--http`, so a guard there never saw a store's new records, and said so only as `adoption: null` in structured content, which a model may not read.

**Why.** The first build started the loop only in `engram serve`, judging one-shot and session processes alike.

**Result.** Every `engram mcp` session runs the loop, and the tool's text states the adoption's age in words (finding 6).

**Consequence.** None beyond the fix.
