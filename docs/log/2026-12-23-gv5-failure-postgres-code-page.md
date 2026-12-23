---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/embedded-postgres.ts
  - packages/core/test/unit/plane/text-index.test.ts
supersedes: none
---

**What.** The card's seeded corpus (Greek, Japanese, a ligature) failed on embedded Postgres on Windows: writes holding a word outside the Windows-1252 code page were refused by the database.

**Why.** initdb took the system's code page for the test cluster's encoding, so the database was not UTF-8. Every earlier test's text happened to fit the code page.

**Result.** The embedded server's initdb is now given `--encoding=UTF8 --locale=C` on every platform; the C locale orders text bytewise, as SQLite does, which the index's ties by id rely on. The corpus passes on both backends, and the rest of the core project with it.

**Consequence.** A real deployment's Postgres must be UTF-8 too; Postgres refuses, never corrupts, otherwise.
