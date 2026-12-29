---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0078-the-approval-queue-by-index.md
  - packages/core/test/unit/plane/approval-work.test.ts
  - packages/perf/src/spec/processes.ts
supersedes: none
---

**What.** The approval acts timed again with the queue's tables, at 10,000 items and 100,000 events on SQLite, by the speed card's harness, on a PC in use, so not a result.

**Why.** The budget of a served call is 100 ms.

**Result.** Medians with the first change alone, then with the tables: `POST /approvals` 62 and 5 ms; `memory_reject` 74 and 61 ms; `memory_context` 121 and 42 ms; `memory_approve` 174 and 166 ms; `memory_promote` 182 and 157 ms. The answers are as long to the byte. On this log the whole fill takes 175 ms, a server's page of it 5 ms.

**Consequence.** What is left of an approval and a promotion is the store: its folder is read before the act and written after it. That is the store check's slice, GV59d3.
