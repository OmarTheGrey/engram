---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/guard-candidates.test.ts
  - packages/server/src/contract.ts
  - packages/server/src/disclosure.ts
  - packages/mcp/src/agent/tools.ts
supersedes: docs/log/2026-12-23-gv52-decision-candidates-lower-cased.md
---

**What.** A guard's candidates: one id in two spellings counts once (its first spelling kept), and each proposal is answered by one item at most: the one stored under its exact spelling, else under its lower-case spelling, else its upper-case one, chosen among the items the reader may ask for by id. Each is still sought in the three spellings by the one primary-key seek.

**Why.** The superseded rule let an item answer any proposal its id equals without regard to case. Items' ids are case-sensitive keys on both backends, so two items may differ only in case; one proposal then admitted both, more than were proposed (the second review's blocking finding).

**Result.** guard-candidates.test.ts covers case twins, a hidden exact twin, both spellings and a capped run, on SQLite and embedded Postgres. An exact twin out of reach answers as an unknown id would.

**Consequence.** No registered config sends candidates.
