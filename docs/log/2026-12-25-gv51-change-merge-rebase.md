---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - packages/core/src/plane/principal.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/property/principal-snapshot.test.ts
supersedes: none
---

**What.** The merge step rebased GV51 onto origin/post-dogfood 7a7a01985 (GV19 and GV29 merged since). Three conflicts kept both sides: GV19's `rebuild(db, options)` and `openProjection` now tell the reach listeners their cause, `rebuild`; REACH_KEY_SQL reads GV19's `gen` and GV51's `head_id` in one statement, and `readKey` joins the generation to the identity and keeps the head's id; GUARD_PATH lists that one statement.

**Why.** Both cards changed the reach key and the rebuild.

**Result.** One resolution changed logic beyond the mechanical: with the carry on, a shell was carried across a rebuild on another handle (the failure entry of this date), now dropped at the next resolve. No migration, no ADR. Pilot-run code edited: packages/core/src/plane/principal.ts. Registered bytes: the 19 runner fixtures and `make bench BENCH=gatemem`, as the gates entry of this date reports.

**Consequence.** None beyond the card.
