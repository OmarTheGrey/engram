---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV73
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/store-stamps.test.ts
  - packages/core/test/property/hidden-requests.test.ts
  - docs/conventions/testing.md
supersedes: none
---

**What.** Several gates failed for reasons outside the change, with ten agents' suites on one computer.

**Why.** At one point under 3 GB of its 32 was free: a test process ended for want of memory, an embedded Postgres dropped its connections, a key could not be derived. Later one git process took a second.

**Result.** The two properties over the served app, and the one that had ended, passed when run again. `store-stamps.test.ts` ran past 30 seconds in two tests; on the base, beside the same load, in one, and the file took as long (140 and 139 seconds). Alone later it passed. Eleven Letta tests and two of doctor's, which run git, stayed past 30 seconds; the two pass when given longer.

**Consequence.** No limit was raised. The time limits are card GV59t's.
