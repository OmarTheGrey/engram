---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/kit/src/index.ts
  - packages/ai-sdk/src/index.ts
  - packages/cli/test/guard-refused.test.ts
  - packages/server/test/admission.test.ts
  - packages/mcp/test/admission.test.ts
supersedes: none
---

**What.** Stacked on card GV22, a guard with a deadline that the server's admission control refused came back from the kit as one whose deadline had passed, and the AI SDK's recall tool told the model so.

**Why.** This card took every answer with no decision for a missed lock, true until card GV22 added two more reasons. Keeping either side of the conflict whole kept the fault or stopped the model call.

**Result.** The refusal keeps its own rule and words. A test holds each path that can meet it, each with a deadline sent: HTTP, `memory_guard`, `engram guard`, the kit and the middleware. HTTP, MCP and the CLI were right already, and untested with a deadline. Pi calls the plane in its own process, where nothing is admitted or refused, so its notice can name only the deadline.

**Consequence.** Card GV36's gateway meets the same three reasons.
