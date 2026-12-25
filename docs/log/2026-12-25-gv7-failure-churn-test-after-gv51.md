---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/deadline.test.ts
  - packages/core/src/items.ts
supersedes: none
---

**What.** After the rebase, the four churn cases of the thirteenth property failed on SQLite and Postgres: one outermost transaction where two were expected.

**Why.** Card GV51 moved the reach's fallback, under write churn, onto the handle's read snapshot (items.ts `consistently`), which takes no lock, so no transaction before the read's own was begun. The test's wrapper forwards the backend's snapshot.

**Result.** The wrapper takes a `snapshot` switch and counts each snapshot use. The cases now run both ways for both reach paths: without a snapshot (a backend lacking one) the fallback is an outermost transaction bounded by the time left, as before; with one, the fallback uses the snapshot and the read's own transaction is the only, bounded, wait. 14 passed on both backends.

**Consequence.** The deadline bounds every wait for the lock that remains.
