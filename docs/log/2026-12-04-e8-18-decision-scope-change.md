---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/E8.18.md
  - docs/decisions/XXXX-mcp-agent-profile.md
supersedes: none
---

**What.** The card's scope was widened mid-card to every operation as a tool, under delegated authority, replacing the first brief's rule that left out tools the plane always denies to a model.

**Why.** The lead wrote on 2026-12-04: "no i dont want the mcp to leave anything to the user everything should be available to do via the agent using engram to use the platform fully without exceptions". The coordinator relayed it as an amendment that wins over the card's brief.

**Result.** Decision 3 of the brief (the inclusion rule) is replaced by ADR XXXX decisions 3 and 4; nothing had been built under the old rule.

**Consequence.** Approvals, grants, promotion, procedures, retention and policy tests are tools of the agent profile; `--review` is not needed there.
