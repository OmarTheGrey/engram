---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - packages/core/test/property/hidden-requests.test.ts
supersedes: none
---

**What.** An approval or a refusal of an item out of the actor's reach read one row more than one of an id the log never held.

**Why.** Appending any event that names an item read the item's row first, though only an allowed event changes it.

**Result.** The row is read for allowed events alone. The paired logs then agree in statements, rows, bodies parsed and round trips, on SQLite and Postgres, with redaction and with shredding.

**Consequence.** The same holds for every refusal of every act that names an item, not only those of the queue.
