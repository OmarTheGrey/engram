---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TWIN-PLAN
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0063-the-employee-twin.md
  - docs/readings/litreview/2606.24322-origin-bound-authority.md
supersedes: none
---

**What.** ADR 0063, decision 5: confirming a model's guess about a person as the person's own statement is an act an agent cannot finish alone, one of four.

**Why.** A confirmation creates content in the person's name. ADR 0060 records what an agent writes as the model's and delegates governance only. The note on origin-bound authority reports 0 successful attacks in 4,032 trials where authority follows the origin of an act.

**Result.** Until card TW8's ADR settles how an answer through the client is attested, only a user-sourced surface confirms. A policy option, absent by default, allows delegated confirmation, attested as delegated.

**Consequence.** With a shareable import (card TW1), a key that outranks the agent (TW38) and completing another's offboarding (TW28), it is an exception to the lead's instruction of 2026-12-04 that the MCP leave nothing to the user; the plan's section 9 names all four for the lead.
