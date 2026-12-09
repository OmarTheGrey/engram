---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW18
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0053-approval-queue-as-a-projection.md
  - packages/core/src/plane/hold.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** An agent under the owner's delegated authority may mark, clear, release, edit and decline. The card asked whether an agent may release its own session's answer; the lead's rule of 2026-12-09 ("Any person only acts must be doable through the mcp, I said it must have everything no exceptions") answers it.

**Why.** The safeguards are accountability: core's plan and a confirm token pinned to the version shown, the `delegated` attestation, an agent's edit recorded `model` and its release no word above `model`, and one notice event (`engram/hold/delegated`). The content actor is refused (`engram/hold/source`).

**Result.** Tested in core, over the served app with a delegate key, through the MCP authority client, and in the delegation invariant's hold generator.

**Consequence.** The hold then guarantees the person is told, not that the person decided; the amendment says so.
