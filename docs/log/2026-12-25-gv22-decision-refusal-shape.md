---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/server/src/app.ts
  - packages/server/src/routes.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** An admission refusal answers 200 with core's `refusedGuard`: an empty context, `decision_id` null, `policy_id` and `cut.rule` `engram/guard/overloaded` or `engram/guard/rate`, `cut.stage` `admission`, and a `Retry-After` header. It is not a 503 or 429. A wrong-credential limit answers 429 `too_many_requests`, since no guard was asked.

**Why.** The plan's rule 4 says a full queue gives an empty context and a reason, and card GV7's lock miss already answers that way, so clients and `memory_guard` read one shape. The queue is entered after the credential check, so an unauthenticated caller learns no policy label.

**Result.** The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Consequence.** The contract's cut gains the stage and two rules; the statistics count both.
