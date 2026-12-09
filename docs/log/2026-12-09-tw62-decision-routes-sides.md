---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW62
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/mcp/test/agent.test.ts
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** `/consent/withdraw`, `/consent/seen`, `/withhold/release`, `/resume` moved to the authority side, and so did the lists `/consent` and `/withholds`, so one MCP tool keeps one side; `/notices` is authority for the same reason, `/acts/plan` content.

**Why.** On the content side a delegate key's call is lowered to the model's (card TW38); the person acts must reach core as the person, delegated. A list appends nothing, so its side changes nothing recorded.

**Result.** The route table test, the delegation property's content-route table and the agent listing agree.

**Consequence.** None beyond the card.
