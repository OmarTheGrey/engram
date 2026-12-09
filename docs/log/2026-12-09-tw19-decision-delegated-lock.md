---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/voice.ts
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/voice.test.ts
  - packages/server/test/voice.test.ts
supersedes: none
---

**What.** Lock, unlock and the seen mark are completable by an agent under delegated authority. Safeguards: a confirm token over MCP, the event attested as delegated, the change marked as the agent's and a notice until seen, and the person asked by form elicitation before a lock or unlock where the client can, a decline stopping it and an accept recorded, never required. A model-sourced act is refused (`engram/twin/voice/lock-source`).

**Why.** The lead's words of 2026-12-09: "Any person only acts must be doable through the mcp, I said it must have everything no exceptions". A first design refused the agent; the coordinator's correction of the same day reversed it.

**Result.** MCP and HTTP tests show a delegated lock attested and noticed, and a relearn refused while locked.

**Consequence.** Card TW62 opens card TW8's confirmation in the same way.
