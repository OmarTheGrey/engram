---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/replay-rows.test.ts
supersedes: none
---

**What.** The first replay that held its rows rebuilt a log the one before it refused.

**Why.** An item of a hand edited event had no grants. Written at once it failed; held, it was replaced by a later version before it was ever written.

**Result.** Found by the comparison with the frozen replay, after 134 generated logs. A second fault was found by asking whether two texts can be one in SQL: two scopes that differ by a surrogate with no pair were two counts in memory and one row on Postgres, which refuses to write a row twice in a statement. The generated logs had met that case three times without the two scopes sharing a class and a status, so it has a test of its own.

**Consequence.** Events that no append would write take the append's path, and texts are compared as the database keeps them.
