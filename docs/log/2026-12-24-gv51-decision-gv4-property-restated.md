---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/principal-snapshot.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** GV4's property said a reach-changing event makes the next read rebuild; it now says the next read rebuilds or carries (exactly one of the two), that a carry comes only from a reader seen before, that `cached` still counts exactly the snapshots of the standing epoch, and it requires carries to occur. Its two-handles test counts a build or a carry. `guard-plans.test.ts`'s list swaps GV3's union for the two seeks and gains the carry's check and the key's `head_id`.

**Why.** The behaviour these lines stated is the one this card changes on purpose; every byte-for-byte comparison in the property is kept as it was, and it now also judges the carried reaches.

**Result.** Both pass on SQLite and embedded Postgres.

**Consequence.** None beyond the card.
