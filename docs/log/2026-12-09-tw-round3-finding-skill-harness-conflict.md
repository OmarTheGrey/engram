---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW42
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/log/2026-12-09-tw42-change-merge-tw17.md
  - packages/mcp/test/skill-calls.ts
  - packages/mcp/test/skill-examples.test.ts
supersedes: none
---

**What.** Cards TW42 and TW17 both extended the MCP skill's example harness, so merging `post-dogfood` (with TW17, #306) into `tw42-person-content` conflicted in `packages/mcp/test/skill-calls.ts` and `packages/mcp/test/skill-examples.test.ts`.

**Why.** TW17 added a colleague's asks line to the examples' parser and seed; TW42's fix pass added a procedure line and its person-content test.

**Result.** Resolved in a normal merge commit by keeping both sides: the parser reads both lines, and the shared `runLoop` makes TW17's asks before TW42's procedural seed. No line of either side was dropped.

**Consequence.** Two cards that extend one test harness at once meet a union merge; the harness now carries both seeds.
