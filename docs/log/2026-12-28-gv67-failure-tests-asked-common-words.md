---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV67
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/guard.test.ts
  - packages/mcp/test/audience.test.ts
supersedes: none
---

**What.** Fourteen CLI and five MCP tests failed when the default moved.

**Why.** Most asked a guard the one word "the", which the store's match finds inside any text and the index leaves out. Others compared a guard's order with a read's, or a command's help with the whole help.

**Result.** The tests that compare a guard with a read name `--retrieval store`; the others ask in words the memory holds. The help's golden text moved in the guard's and why-not's sections alone.

**Consequence.** A test of a guard asks as a person would: the walk's defect had hidden behind such questions.
