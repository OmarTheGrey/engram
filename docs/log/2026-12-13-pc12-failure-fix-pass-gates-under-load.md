---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - scripts/test/no-docker.test.ts
  - packages/runner/test/b6.test.ts
supersedes: none
---

**What.** After the fix pass and the rebase, the full runner and scripts run failed five tests: four that spawn `run.ts` timed out (b6, count, lint-fault-set, lint-faults), and `no-docker.test.ts` read a temporary probe file another test of the same run had just removed (`packages/core/test/property/.lint-probe-*.ts`).

**Why.** Load from other agents' suites on the machine, and a race between two tests of the scripts project that this card does not touch.

**Result.** The five files pass when run alone (56 tests); every other test of the two projects passed in the full run (1,581).

**Consequence.** None for the card.
