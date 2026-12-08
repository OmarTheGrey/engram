---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/test/agent.test.ts
  - docs/decisions/0060-mcp-agent-profile.md
supersedes: none
---

**What.** The twin toolset's description budget rises from 2,400 to 2,600 characters, by an amendment to ADR 0060.

**Why.** Cards TW14 and TW16 were built side by side; each tool fitted alone (TW16's toolset took 2,397), and after the rebase onto card TW14 the toolset took 2,492. Shortening `twin_ask_person` further would drop what it does; card TW11 raised the budget the same way for its two tools.

**Result.** `agent.test.ts` holds 2,600; the rest of the profile keeps 6,500 and every description stays under 300.

**Consequence.** A later twin tool has 108 characters before the next amendment.
