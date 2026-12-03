---
date: 2026-12-03
author: claude-agent
type: decision
card: RN2
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/decisions/XXXX-durable-runner-tasks-and-record-of-truth.md
  - packages/runner/src/durable/run.ts
  - packages/runner/test/durable.test.ts
supersedes: docs/log/2026-12-03-rn2-decision-restart-reenters-window.md
---

**What.** Rows from checkpoints an earlier invocation finished and paid for are written on resume without a spend check; a stop record counts them in `checkpointed_rows`. Decided by the orchestrating session under the lead's instruction of 2026-12-03 to close open items.

**Why.** Verification finding V1: such rows cost nothing more. The superseded entry said the durable runner stops as the default runner does; with finished checkpoints to write it need not.

**Result.** A width-3 run killed with two sessions checkpointed behind a slow first one, resumed under a ceiling with room for one paid session: both runners make 2 calls; the default runner writes 2 rows and stops, the durable runner 4 and stops with `checkpointed_rows: 2`, otherwise the same record.

**Consequence.** ADR XXXX decisions 3 and 5, AGENTS.md and the tests' wording state it.
