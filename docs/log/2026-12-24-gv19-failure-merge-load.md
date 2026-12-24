---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/unit/log/attestations.test.ts
  - packages/core/test/unit/twin/temporal.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - packages/cli/test/review-verification.test.ts
  - packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** At the merge step, on the rebased head, the whole core project failed five tests in four files and the CLI project two tests in two files, with other agents' suites running on the machine.

**Why.** Each failure was time: a 30 or 60 s test timeout, the guard harness's 300 s, Postgres cancelling ANALYZE at 30 s in `guard-plans.test.ts`, and the 5,000-name index built in 5,171 ms against its 5,000 ms bound.

**Result.** Each of the six files passed run alone (exit 0); no code changed.

**Consequence.** Load, not the rebase. The core and CLI projects count as passed with these files rerun alone.
