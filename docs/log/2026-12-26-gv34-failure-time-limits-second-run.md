---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/server/test/leakage.test.ts
  - packages/cli/test/tui/reach.test.ts
  - packages/runner/test/b3.test.ts
  - packages/runner/test/lint-faults.test.ts
  - packages/core/test/bench/seed-loader.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/cli/test/tui/twin.test.ts
supersedes: none
---

**What.** The whole projects ran through the shared queue twice, after the review's fix and after the frozen mutant's. Only time limits failed. First run: two guard-harness tests, the leak suite's alike test, reach.test.ts's palette test, b3.test.ts's Letta acceptance and one lint-faults test. Second, of core, server, CLI, MCP and bench: guard-harness and reach.test.ts again, one test each of seed-loader, secrets and twin.test.ts.

**Why.** Load, four gates at a time: each file passes alone at its unchanged limit. b3.test.ts missed it alone once more, then passed alone, 256 s for the file.

**Result.** `make test-invariants` exits 0 as one command in both runs, which the build never reached (115, 50 and 3 tests). `make test-e2e` exits 0. No limit was changed.

**Consequence.** b3.test.ts stays close to its limit on this machine, on the base too.
