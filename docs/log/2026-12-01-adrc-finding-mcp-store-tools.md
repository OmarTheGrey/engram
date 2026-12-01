---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass.ts
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** MCP tools that reach a store are not wrapped through the gate.

**Why.** ADR 0014 decides they are; card A6 added only a deny of the reference memory server's three delete tools, which its own comment calls "A partial layer, not the fix".

**Result.** Create and add tools of a third-party MCP memory server reach their store ungated.

**Consequence.** A follow-up of card A6 (backlog, card ADRC section).
