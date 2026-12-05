---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW40
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/consent.ts
  - docs/decisions/0052-consent-declaration-and-topic-matching.md
supersedes: none
---

**What.** An agent's declaration must end within 30 days of being declared, a constant (`AGENT_DECLARATION_DAYS`), not a policy option.

**Why.** The review's F6 asked to decide or build a bound. Policy options belong to card TW39, merged, which added none for consent; a new option is its own card. Thirty days covers a holiday or a project while ensuring an agent's restraint lapses unless the person renews it. The person may declare any length.

**Result.** Built and tested in core, server and MCP (an open or too-long agent declaration is refused, the event names the bound).

**Consequence.** A later card may make it a policy option; this one decides it under the lead's delegation, and the lead may overturn it.
