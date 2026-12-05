---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW39
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/runner/test/b3.test.ts
  - packages/runner/test/count.test.ts
  - packages/runner/test/lint-fault-set.test.ts
  - packages/runner/test/lint-faults.test.ts
  - packages/adapters/test/conformance/conformance.test.ts
  - packages/adapters/test/letta/sealed.test.ts
supersedes: none
---

**What.** Tests timed out on the busy machine in two runs. With `make test-repro` running beside the core, runner and scripts projects, four runner files timed out: `b3`, `count`, `lint-fault-set`, `lint-faults`. In the first full `make test`, three more did: the Letta conformance test, Letta `sealed`, and runner `lint-faults`.

**Why.** Other agents' suites and the repro ran at the same time. Letta's git commits and the runner's child processes passed their 30 and 300 second limits.

**Result.** Run alone, each file passes: the four runner files with 52 tests, the three others with 407. No code changed.

**Consequence.** On this machine, the gates run one at a time.
