---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/request-events.ts
  - packages/core/src/plane/evidence.ts
  - packages/core/test/unit/plane/approval-work.test.ts
supersedes: none
---

**What.** The approval acts timed before and after ADR 0078's first change, at 10,000 items and 100,000 events, by the speed card's harness, on SQLite, on one world. The computer was in use by other work throughout (12 to 16 cores), so these are not results.

**Why.** The budget of a served call is 100 ms.

**Result.** Before (one sample) and after (median): `POST /approvals` 32.7 s and 62 ms; `memory_approve` 141 s and 174 ms; `memory_reject` 61.7 s and 74 ms; `memory_promote` 97.6 s and 182 ms; `memory_context` 34.3 s and 121 ms; the console's first overview 35.1 s and 1.04 s. On Postgres after: 96, 239, 105, 256 and 162 ms.

**Consequence.** What is left of approve and promote is mostly the store's sweep, and of the overview the findings, which read the log twice. A list still asks four statements for each request its reader may decide.
