---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/core/test/db/schema-v2.test.ts
  - fixtures/schema/MemoryItem/invalid/category-too-long.json
supersedes: none
---

**What.** The review found the category unbounded. A 9,000-character word written at version 2 was stored on SQLite; on Postgres `Plane.write` threw at the label index ("index row size 6728 exceeds btree version 4 maximum 2704"), stored nothing, and the log recorded a deny `engram/write/store-failure`, naming a failure of the log's own index as the store's.

**Why.** The category was a key of migration 15's index, and no length was stated; the build tested only short words.

**Result.** `Category` is at most 64 characters (`CATEGORY_MAX`); the JSON Schema gains `maxLength`. A test on both backends shows 65 and 9,000 characters denied as `engram/write/schema`, with no throw, and 64 allowed; an invalid schema fixture holds 65.

**Consequence.** One outcome per request on every backend. A declared policy category is bounded alike.
