---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/consent-review.test.ts
  - packages/core/src/side-tables.ts
supersedes: none
---

**What.** The review's F10: nothing held a new table to the register of person-keyed side tables, so a later card could add one its offboarding never erases.

**Why.** The register is a list a card must remember to extend.

**Result.** `side-tables.ts` gains `TABLES_NOT_PERSON_KEYED`, each table a migration creates and no person keys, with its reason. A test reads every `CREATE TABLE` of every migration on both backends and fails on a table neither registered nor exempt, on a register or exemption entry no migration creates, and on a table in both.

**Consequence.** Closed; cards TW8, TW11, TW18 and TW28 meet the test when they add their tables.
