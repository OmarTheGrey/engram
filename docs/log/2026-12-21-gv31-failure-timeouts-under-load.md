---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - packages/cli/test/parity.test.ts
  - packages/cli/test/doctor.test.ts
supersedes: none
---

**What.** Three gates failed under load, each passing when run alone. In `make test-invariants`, the delegation property on Postgres got no answer to its connect within 60 s (`DbTimeoutError`). A test of mine run at the same moment had started a second embedded Postgres, which also failed to clean up (EBUSY). The cli project timed out at 30 s on `parity.test.ts`'s positive control and on a doctor check.

**Why.** Four other agents were working on the machine, and I overlapped two Postgres-backed runs.

**Result.** `make test-invariants` rerun alone: exit 0 (60, 23 and 3 tests). `parity.test.ts`: 38 passed alone. `doctor.test.ts`: 45 passed alone. After the rebase the parity controls take card GV23's 120 s.

**Consequence.** Gates that start embedded Postgres are run one at a time.
