---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/db/schema-v2.test.ts
  - packages/core/test/db/schema-v1-log.golden.json
supersedes: none
---

**What.** The review found the version 1 log test circular: the log was written by the new code with migration 15 dropped, the second test checked key order and not values, and the card's `engram log verify` OK was asserted as UNSIGNED.

**Why.** No artefact of the code before the card was kept to compare against, and no checkpoint outside the log was signed.

**Result.** `schema-v1-log.golden.json` was recorded at 90d194299 (post-dogfood before the card) on SQLite from the same seeded operations, with a checkpoint signed under the fixed test key. The new code's log equals it row for row (bodies, chain entries, head, salts and checkpoint) on SQLite and Postgres, and verifies OK under the earlier code's checkpoint before and after migration 15.

**Consequence.** "Byte for byte as before" is now shown, not assumed.
