---
date: 2026-12-01
author: claude-agent
type: change
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/crypto/rotate.ts
  - packages/core/test/unit/crypto/rotate.test.ts
supersedes: none
---

**What.** Added `rotateOperatorKey`: every live data key and every wrapped digest key rewrapped under a new operator key in one transaction that appends the rotation's event; and `checkLiveOperatorKey`, which stops a provider wrapping a new key under an operator key the log's keys were rotated away from.

**Why.** ADR 0051 decision 9 makes rotation what reaches backups, and `rewrapDataKeys` left the digest key and the event out.

**Result.** 17 tests on SQLite and embedded Postgres pass (`pnpm exec vitest run --project @engram/core packages/core/test/unit/crypto/rotate.test.ts`). Four mutants killed: the insert guard in `ensureDataKey` removed (2 tests fail), the digest rewrap removed (10), the rotation's own key check removed (2), the digest insert guard removed (2).

**Consequence.** The CLI's rotate command calls it.
