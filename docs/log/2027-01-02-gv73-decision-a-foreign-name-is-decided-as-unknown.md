---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: GV73
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0053-approval-queue-as-a-projection.md
  - packages/core/test/unit/plane/foreign-close.test.ts
supersedes: none
---

**What.** A promotion of an item that names a request its maker cannot read goes on as if the named id were unknown. It is not refused.

**Why.** A refusal would tell its maker that the id has a request. And an item may honestly name a source its writer can no longer read.

**Result.** Over four worlds (the id never held, a request that waits, one refused, an item often rewritten) the promoter's answers, events, statements, rows, bodies opened and round trips are equal, on SQLite and Postgres.

**Consequence.** The rule needs no check at the gate, so no preset's decision moves.
