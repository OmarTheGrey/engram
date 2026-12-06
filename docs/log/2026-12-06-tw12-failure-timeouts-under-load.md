---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW12
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/postgres.test.ts
  - packages/core/test/unit/dogfood-report.test.ts
  - packages/core/test/unit/crypto/digest-key.test.ts
  - packages/core/test/unit/db/migrate-race.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/core/test/unit/plane/cross-handle-verify.test.ts
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/operator-key.test.ts
supersedes: none
---

**What.** Run beside other heavy jobs (`make api-check`, the delegation invariant), six core tests and four CLI tests failed: timeouts of 30 and 60 seconds, a Postgres answer past its 1,000 ms limit, and a timed admission check of the secret rules.

**Why.** Machine load: each is a timing or embedded Postgres test, and none touches the facet grant.

**Result.** Rerun alone, the six core files pass (411 tests), and the CLI project passes whole when run alone.

**Consequence.** Gates are read from runs made one at a time.
