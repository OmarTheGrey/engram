---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/audit/report.ts
  - packages/core/test/unit/audit/report.test.ts
supersedes: none
---

**What.** The kit's shred setup made POST /audit/export answer 500 on every shredding log: "audit: 8 event rows to the head are not events this plane writes (first seq 0)". `engram audit export` on such a log failed the same way.

**Why.** Core's `eventsTo` parsed the event rows as stored; under erasure.mode shred a person scope's content is stored sealed, which the event schema refuses. Every other reader of the log opens a row first (`parseEvent`).

**Result.** `eventsTo` opens each row as every reader does, a row that does not parse staying as stored and counted bad. A core test counts a sealed log as the same log unsealed; it failed with the old code and passes with the new.

**Consequence.** No audit statement over a shredding log had been made before; none is registered, so no result moves.
