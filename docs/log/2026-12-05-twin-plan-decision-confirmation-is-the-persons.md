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

**What.** ADR 0063, decision 5: confirming a model's guess about a person as the person's own statement is the one Twin act an agent cannot finish alone.

**Why.** A confirmation creates content in the person's name. ADR 0060 records what an agent writes as the model's and delegates governance only. The note on origin-bound authority reports 0 successful attacks in 4,032 trials where authority follows the origin of an act.

**Result.** Over MCP the tool asks the person through the client where the harness supports it, and otherwise answers with the command to run. A policy option, absent by default, allows delegated confirmation, attested as delegated.

**Consequence.** This stands beside the lead's instruction of 2026-12-04 that the MCP leave nothing to the user; the plan's section 9 names it. Card TW8 builds it.
