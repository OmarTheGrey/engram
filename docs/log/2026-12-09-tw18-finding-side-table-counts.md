---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/test/db/backends.test.ts
  - packages/core/test/unit/log/attestations.test.ts
  - packages/core/test/unit/plane/ask-owner.golden.json
supersedes: none
---

**What.** A new person-keyed table and migration move expectations in other cards' tests: the offboarding report's `side_table_rows` gains `review_marks` (card TW16's golden and three tests), the offboarding asks one more statement (38), the log emptier test fills every table, card TW34's migration test applied 11 then every later migration, and the dogfood report's rule list names the new ids.

**Why.** Each enumerates tables, migrations or rule ids.

**Result.** Each updated to name what this card adds; nothing else in them moved.

**Consequence.** Card TW19's migration 12 moves the same tests.
