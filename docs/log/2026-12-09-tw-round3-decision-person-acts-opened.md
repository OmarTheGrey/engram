---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW62
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0071-every-person-act-through-the-mcp.md
  - docs/tasks/TW62.md
  - docs/log/2026-12-08-tw-round2-decision-eighth-act-kept.md
supersedes: none
---

**What.** Card TW62 was added in the round and opens to an agent under delegated authority the eight acts ADR 0063 (decision 5) and ADR 0065 (decision 8) left to the person, and four more.

**Why.** The lead's words of 2026-12-09: "Make sure everything you make is accessible through the mcp as that's the main interface for engram", then "Any person only acts must be doable through the mcp, I said it must have everything no exceptions". This overturns round 2's choice to keep card TW16's eighth act from agents.

**Result.** ADR 0071: each act needs core's plan and its confirm token, is attested delegated, names itself in its reason as the agent's act, and stays a notice until the person marks it seen. Agent content stays `model`; `--authority model` stays refused.

**Consequence.** Card TW18 folded its hold acts into the person acts.
