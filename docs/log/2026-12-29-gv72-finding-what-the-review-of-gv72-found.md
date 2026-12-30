---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV72
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/text-door.test.ts
  - packages/core/test/unit/plane/one-in-sql.test.ts
  - packages/core/test/db/hostile-upgrade.test.ts
supersedes: none
---

**What.** Seven smaller findings of the review of card GV72.

**Why.** Each is a place where an id met a rule made for something else.

**Result.** Six are fixed. A store place with U+FFFD is taken. An offboarding cut short finds its own begin mark. Kept text does not follow an item into another scope. On Postgres an owner with U+0000 can export, such a store key stops no adoption, and an upgraded log's projection verifies. A deep record under an erased id is refused once. A key rotation refuses an odd actor.

**Consequence.** One stays as a limit: SQLite's driver gives no text after U+0000, so a column altered there passes the check. It takes write access to the database, is older than the card, and no decision reads whose a record is from it.
