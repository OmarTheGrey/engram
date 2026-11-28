---
date: 2026-11-28
author: claude-agent
type: change
card: E2.15
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/supersede.ts
  - packages/core/test/unit/plane/provenance-holds.test.ts
  - packages/mcp/test/supersede.test.ts
supersedes: none
---

**What.** A close, a rewrite that changes only valid_to, now records the item's provenance as it stood; the closer stays the event's actor and the reason says `provenance kept`.

**Why.** Card E2.15 (c), card L6's finding: on medium an agent's close turned a person's fact into a model-written one.

**Result.** The agent's close of Dana's fact keeps kind user and actor person:dana; a co-holder's tool-sourced close keeps the owner's provenance; a rewrite changing content too takes the writer's, as before. Mutation check: disabling `keptOnClose` fails 2 of 11 tests in the new file. The two MCP tests that pinned the old behaviour now expect the provenance kept.

**Consequence.** `docs/dogfood.md` limit 4 and the watch row say so.
