---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** With no store, `memory_guard` told the model that records written into a store outside the plane since it was last read were not in its answer. There was no store, so nothing could be missing: a false sentence shown to a model, which might then hedge an answer that was complete.

**Why.** The fix pass's wording read `adoption: null` as "no loop runs here", but `engram serve` and `engram mcp` run the loop whenever they hold a store, so on those surfaces null means no store. The agent profile's test asserted the false sentence.

**Result.** `adoptionWords` returns no line for null; the test now asserts the tag ends the text, and a new test covers the three cases.

**Consequence.** None beyond the fix.
