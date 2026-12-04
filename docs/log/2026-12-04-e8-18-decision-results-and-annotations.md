---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/agent/kit.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** Every agent-profile tool has every annotation and structured content; reads are tagged text with metadata-only structured content; every other answer withholds item content; no outputSchema; the c7 listing keeps its bytes, without annotations.

**Why.** Recalled content must reach a model only inside the memory tag, and an annotation on the c7 listing would move D13's snapshot. An output schema would restate the route table's schemas a second time.

**Result.** Tested: no fixture content in any read's structured content or in events, diff, export or lineage answers; a mutant that stops withholding fails three tests.

**Consequence.** memory_get is the way to see an item's content.
