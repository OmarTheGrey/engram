---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/test/property/principal-snapshot.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - docs/architecture.md
supersedes: none
---

**What.** Item 3: `REACH_KEY_SQL` also reads the epoch event's identity, its chain hash when the log is chained, else its event id, by two index seeks. The hit test, `settle` and `confirmUnderLock` compare seq and identity. GV4's review points 2 and 3: "at its next read" corrected in `principal.ts` and `docs/architecture.md`, and settle's untrusted-key branch tested.

**Why.** A log cut back and regrown to the epoch's seq was served stale (GV4's final review, point 1).

**Result.** New cases on SQLite and embedded Postgres: a cut and regrown log, chained and unchained, gives no hit and the uncached reach; the same cut between the key's read and the lock is refused; an untrusted row drops every snapshot. The statement plans as seeks on both backends. Pilot-run code edited: `plane/principal.ts`. Registered bytes: the property shows cached equals uncached.

**Consequence.** No migration.
