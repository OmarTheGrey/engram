---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/one-in-sql.test.ts
  - packages/core/src/plane/hits.ts
  - packages/core/src/plane/read.ts
supersedes: none
---

**What.** An item above clearance was given to an asker who is not its owner, when a database cannot tell their ids apart.

**Why.** A lone surrogate is stored as U+FFFD, so the ids `person:a` with one and with the other are equal in SQL. An owner passes its own clearance by the owner column, and nothing asked the record.

**Result.** Found by a check asked for: the guard gave such an item, and so did a plain read and a read by id, which are older than this card. A grant never did, since the read filter takes it from the record. Whose an item is is now decided last by the record in all three.

**Consequence.** A statement finds candidates and never decides an id. A test asks both ways, on both backends. An id with U+0000 still fails its own calls on Postgres, which card GV72 holds.
