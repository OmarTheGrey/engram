---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW18
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/hold.ts
  - packages/core/src/policy/person-acts.ts
  - packages/mcp/src/agent/tools.ts
  - docs/decisions/0071-every-person-act-through-the-mcp.md
supersedes: docs/log/2026-12-09-tw18-decision-delegated-acts.md
---

**What.** An agent under the owner's delegated authority may mark, clear, release, edit and decline, as the lead's rule of 2026-12-09 says ("Any person only acts must be doable through the mcp, I said it must have everything no exceptions"), now as ADR 0071's person acts.

**Why.** The safeguards are card TW62's: core's plan (the held answer's version, an edit's whole reply), a confirm token bound to it, the `delegated` attestation, core's clause on the event, one notice per plan on TW62's list until the person marks it seen; an agent's edit is recorded `model`, its release no word above `model` and labelled as the agent's. The content actor is refused (`engram/hold/source`). The card's own notice event is gone.

**Result.** Tested in core, over the served app, through the MCP and by generator 9.

**Consequence.** The hold then guarantees the person is told, not that the person decided.
