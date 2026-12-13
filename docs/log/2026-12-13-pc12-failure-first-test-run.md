---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/pc12-interim.test.ts
  - research/tests/test_interim_tier.py
supersedes: none
---

**What.** The first run of the new tests against the implementation failed three of them, each a fault in the test.

**Why.** One recorded calls before the run's first cap check, which imports a new ledger's earlier calls, so they were counted twice; one expected a stop where the day's count and the next session's estimate summed exactly to the budget, which passes by design; one planted a register without the `none` group, so the group check refused it before the interim rule could.

**Result.** The tests now check the cap before the first call as a run does, plant two more requests so the estimate passes the budget, and add the group; all pass.

**Consequence.** None for the implementation.
