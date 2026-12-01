---
date: 2026-12-01
author: claude-agent
type: decision
card: E8.8
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/contract.ts
  - packages/core/src/plane/approvals.ts
supersedes: none
---

**What.** Every surface shows a request's item by id, version, scope and target, never its content.

**Why.** Plane.approvals returns no content, and the read filter and visibleEvents withhold a candidate's content; showing it to approvers would be a disclosure rule outside core (AGENTS.md rule 1, card RD1).

**Result.** The inspector links each item to its page; the CLI and the TUI print its id.

**Consequence.** A finding asks core to disclose a candidate to those who may decide its request.
