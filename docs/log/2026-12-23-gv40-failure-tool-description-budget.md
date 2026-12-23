---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV40
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/test/agent.test.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** The first wording of `memory_guard`'s description with `candidates` was 374 characters, and `packages/mcp/test/agent.test.ts` failed: every agent-profile tool's description must be under 300.

**Why.** The sentence about candidates was appended to a description already at 271.

**Result.** Reworded to 277 characters; the test passes and the govern toolset stays under its 3,000.

**Consequence.** The skill's loop carries the full guidance (what to say when an id is dropped), which the description has no room for.
