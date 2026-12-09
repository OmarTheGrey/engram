---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/citations.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** The review found two blocking defects: a reply's gaps and conflict notes reached the asker unchecked, and the MCP owner's record did not say what the twin said.

**Why.** The check read only `reply.answer`, and the renderers passed `reply.gaps` and `reply.conflicts` through; the MCP record printed a line per answer and no text.

**Result.** Both closed, each with a test written first (`citations-review.test.ts`, `twin-answer-review.test.ts`, `packages/mcp/test/twin-answer.test.ts`); the review's probe now gives the answer without the gap.

**Consequence.** None.
