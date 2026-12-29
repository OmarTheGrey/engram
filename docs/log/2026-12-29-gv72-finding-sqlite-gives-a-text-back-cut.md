---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV72
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/text.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/db/migrate-bodies.ts
supersedes: none
---

**What.** Node's SQLite driver ends a text column at U+0000 when it reads it back.

**Why.** So `person:a`, U+0000, `b` reads back as `person:a`, who is anyone. A comparison in SQL keeps them apart; one in JavaScript on a column does not.

**Result.** `person:a` could have the other's read explained, and see how the other's acts were verified. Both now ask the event. A guard, a read and a read by id gave nothing away, since SQL decides there; tested on both pipelines. The JSON functions keep it whole, but write half of a surrogate pair as three stray bytes where the driver writes U+FFFD, so an upgraded owner was one no lookup found.

**Consequence.** Whose a row is, is read from the record. `keptAs` states what a column gives back.
