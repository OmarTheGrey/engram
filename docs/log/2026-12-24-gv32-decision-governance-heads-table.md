---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV32
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - packages/core/src/side-tables.ts
  - packages/core/test/db/schema-v3.test.ts
supersedes: none
---

**What.** Migration 19, which the card says adds nothing to stored bodies, creates the side table `governance_heads`: the policy and each actor's memberships, level and source as last recorded, keyed by kind and subject, with a digest, the canonical state and the recording event's seq. It is the log's own table (`TABLES_NOT_PERSON_KEYED`), not swept at offboarding.

**Why.** Card GV32b decides at every open and reread whether something changed: without a head, an unbounded scan for the last governance event; with it, one primary key seek. A column on `events` was refused: it would duplicate a body field outside the chain and change the guard path's insert statement (card GV3's `GUARD_PATH`). Putting the table here keeps GV32b free of migrations. Sweeping a person's row would record their configured memberships again as a change.

**Result.** The table exists, empty, on both backends.

**Consequence.** GV32b writes it in each event's transaction.
