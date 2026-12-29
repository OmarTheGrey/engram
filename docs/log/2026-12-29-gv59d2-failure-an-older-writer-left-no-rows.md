---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/approval-events.ts
  - packages/core/test/unit/plane/approval-tables.test.ts
  - packages/server/test/approval-fill.test.ts
supersedes: none
---

**What.** A process of an older Engram that held a log open through ADR 0078's migration would go on appending and make no rows in its two tables. A waiting request it wrote would then be in no list, until a rebuild.

**Why.** The tables said only whether their first fill was done, not how far they reach. The orchestrator's reading of the step found it.

**Result.** The head of the projection now names the last event the tables are complete to. An append moves it on only from the event before. An answer that finds it behind reads the log as before, and the fill goes over what is missing. Held by generated turns of both writers on two handles, a log cut back, a backup and a rebuild.

**Consequence.** It costs a write 0.001 ms on SQLite and 0.005 on Postgres, on a PC in use.
