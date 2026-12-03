---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.6
chapter: design
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/plane/procedures.ts
  - docs/log/2026-12-01-e8-8-finding-approver-blind.md
supersedes: none
---

**What.** The queue gives a procedure's text (content, SKILL.md, name, scan findings) to a user-sourced member of its scope only; any other actor gets the entry without it.

**Why.** The read filter withholds a candidate, so a reviewer could not see what they admit (E8.8's finding "approver-blind"). A user-sourced member is exactly who the gate lets present a replay (ADR 0046, decision 4; ADR 0026's membership rule), and an agent reading unadmitted procedures is the risk the read filter exists for.

**Result.** Core decides it (`procedureDisclosed`); a test shows an agent member gets no text.

**Consequence.** The gap stays open for semantic candidates in the approval queue (backlog row).
