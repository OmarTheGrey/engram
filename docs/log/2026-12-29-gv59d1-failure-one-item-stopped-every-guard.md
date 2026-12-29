---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/stored-json.ts
  - packages/core/test/unit/plane/hostile-text.test.ts
supersedes: none
---

**What.** One accepted item could stop every guard that met it, for good, on either backend.

**Why.** This card's statements took a path of the stored body. Postgres fails that where the body holds a lone surrogate or U+0000 anywhere, SQLite where it is nested deeper than a thousand levels. The plane accepts all three.

**Result.** Found by the review of GV59d4 on Postgres, and here on SQLite, the default. Each kind stopped guards for a member, a grantee and the owner, and view as, but no plain read. Nothing leaked: a guard that fails gives nothing. A body is now read through one helper that cannot fail, and every guard answers such items as the one before the card did.

**Consequence.** No test drew text a database refuses. It is now a case for every guard and read. The older migrations have the same fault, which needs a card.
