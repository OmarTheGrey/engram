---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - Makefile
  - packages/runner/test/b3.test.ts
  - packages/runner/test/b6.test.ts
  - packages/runner/test/count.test.ts
  - packages/runner/test/lint-fault-set.test.ts
  - packages/runner/test/lint-faults.test.ts
supersedes: none
---

**What.** Two failures met on the gates. `make interim` first took its output folder from `OUT`, which the Makefile already sets for `make thesis` (`research/thesis/drafts`), so every interim run would have written there; the acceptance run showed it in the printed command, and no folder was made since both runs were refused. And two full runs of the runner and scripts projects failed four, then five, tests on their timeouts, each a test that spawns `run.ts`.

**Why.** A Makefile variable with a default leaks into every target; the machine ran other agents' suites beside these.

**Result.** The option is `INTERIM_OUT`. `b3.test.ts`, `b6.test.ts`, `count.test.ts`, `lint-fault-set.test.ts` and `lint-faults.test.ts` pass when run alone (64 tests); every other test of the two projects passes in the full run (1,563).

**Consequence.** None for the card.
