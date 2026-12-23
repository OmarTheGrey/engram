---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/core/src/db/migrate.ts
  - packages/core/src/events.ts
  - packages/core/src/policy/options.ts
  - packages/core/test/db/schema-v2.test.ts
  - packages/core/test/unit/schema.test.ts
  - packages/core/test/unit/policy/load-options.test.ts
  - docs/decisions/0002-schema-and-generated-contracts.md
supersedes: none
---

**What.** Card GV9: schema version 2, an item's optional `sensitivity` and `category`; migration 15 adds their projection columns and index, rewriting no body; the policy's `sensitivity` block, refused naming GV10 and GV11; `make api`; schema fixtures; ADR 0002's amendment. No MCP tool (card GV11 adds `memory_label`).

**Why.** ADR 0072 decision 10 and ADR 0073 decision 30: nothing could hold an item from a reader by level or category.

**Result.** No behaviour changes: nothing reads the label; the block is refused. A chained version 1 log verifies after the migration on SQLite and Postgres. Pilot-run code edited: schema.ts, events.ts, read.ts and the other event writers (value unchanged), migration 15. Registered bytes: every record without a label is written at version 1; presets, profiles and C3 and C4 text keep their sha256; replays and bench below.

**Consequence.** GV10 and GV11 build on it; the residue rows move at merge.