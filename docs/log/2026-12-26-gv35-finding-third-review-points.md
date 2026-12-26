---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ai-sdk/README.md
  - packages/core/src/plane/read.ts
  - docs/tasks/GV56.md
supersedes: none
---

**What.** The third review found no blocking point. Corrected here: the failure entry of the wordless prompt no longer says its MCP test was seen to fail first; `reads nothing of the reach` is now `reads no row of the reach`, since a withhold in force still filters the reach already held in memory; the AI SDK README says a long question passes the deadline on the index.

**Why.** Each sentence was stronger than the code.

**Result.** The review counted the rows of a prompt in a real pi session: 25 for a question and 22 for "why?" on the index, 23 and 22 without it, the same after 20 and after 3,000 earlier guards.

**Consequence.** Card GV56 keeps the long question (its item 1) and `b3.test.ts`, which has met its 300 second limit alone in one card's run and missed it in others (its item 6).
