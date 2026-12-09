---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW42
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/mcp/test/skill-calls.ts
  - packages/mcp/test/skill-examples.test.ts
supersedes: none
---

**What.** `origin/post-dogfood` (61f7d30b, with TW17 #306 and its cells #307) merged into `tw42-person-content` with a normal merge commit.

**Why.** TW17 and this fix pass both extended the skill examples harness, so the two test files conflicted.

**Result.** Both sides kept: `skill-calls.ts` parses TW17's `asks` line and this card's `procedure` line, each documented in the header; `skill-examples.test.ts` keeps the shared `runLoop`, which now makes TW17's colleague asks (saved as `$ask1` and on) before this card's procedural seed, and the person-content test beside it. Every conflict was a union; no line of either side was dropped. The gates are in the PR.

**Consequence.** The harness carries both seeds, and every loop runs through one runner.
